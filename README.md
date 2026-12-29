<div align="center">

# Pixel Cat 3D — Voxel Cursor Pack for Windows

**46 animated 3D voxel pixel-art cursors + a zero-dependency live Windows tray watcher.**  
Chases a glowing red laser dot, walks & gallops by speed, turns smoothly in 3D, slaps clicks, hauls drags, tumbles on scroll, curls up to sleep when idle, and collapses dizzy when spun in circles.

[![Pixel Cat 3D Animated Showcase](preview/demo.gif)](https://drive.google.com/file/d/1SaMAtfomk2fDnD7U4s6z8MxWfaqtmOtn/view?usp=sharing)

> **[Watch Full HD Demo Video with Audio (Google Drive)](https://drive.google.com/file/d/1SaMAtfomk2fDnD7U4s6z8MxWfaqtmOtn/view?usp=sharing)** · **[Open Interactive Local Preview (`preview.html`)](preview.html)**

</div>

---

## Highlights

- **46 Custom 3D Voxel Cursors** (`40 .ani` animated + `6 .cur` static) with crisp flat-shaded voxel lighting and dark pixel outlines for visibility on both light and dark wallpapers.
- **Full 15-Role Windows Cursor Scheme** — covers Arrow, Link Select, Busy, Working in Background, Compact Cat I-Beam, Crosshair, Help, Unavailable, Move, all 4 Resize directions, Handwriting, and Alternate Select.
- **Live Reactive Tray Watcher (`PixelCatWatcher.cs`)** — compiled locally on install using Windows' built-in .NET Framework 4 compiler (`csc.exe`), with **zero third-party runtime dependencies**:
  - **Bidirectional Speed-Sensitive Motion**: sits blinking beside a red laser dot when still, walks gently (`>= 45 px/s`), and breaks into an 8-frame gallop with pixel dust puffs (`>= 480 px/s`).
  - **Silky 5-Frame 3D Turn-Around**: smoothly rotates through 5 custom 3D turn frames (`cat_turn_0..4.cur`) whenever you reverse horizontal direction, flipping both the cat and the laser dot.
  - **3-Button Click Reactions**: distinct Left-Click Slap (with gold sparks), Right-Click Bop, and Middle-Click Pounce animations (mirrored L/R).
  - **Drag Haul**: holds and hauls while left-dragging (`>= 10px` threshold).
  - **Mouse & Laptop Touchpad Scroll Animations**: falls downward on scroll-down and rises on scroll-up via 3 capture channels (Win32 Raw Input `WM_INPUT`, dedicated `WH_MOUSE_LL` wheel hook, and passive Synaptics SMBus touchpad COM monitoring).
  - **Idle Sleep**: after 3 seconds of inactivity, plays a 4-frame curl-down transition into an 8-frame curled nap with floating blue `Zzz`s.
  - **Circular Spin → Dizzy Collapse**: swirl your cursor ~2.6 circles to trigger a 6-frame tumble collapse onto the floor followed by an 8-frame sprawled dizzy animation with orbiting gold stars.
- **DPI-Aware Live Sizing & Safe 1-Click Restore**: switch between `32px`, `48px` (default), and `64px` from the tray menu; automatically backs up your previous Windows cursor scheme before applying.

---

## Visual Preview

<details open>
<summary><strong>All 46 Cursors Showcase Sheet</strong></summary>
<br>
<img src="preview/showcase.png" alt="Pixel Cat 3D — Full 46-Cursor Showcase Sheet" width="100%">
</details>

<details>
<summary><strong>Walk, Run, Sleep &amp; Slap Motion Frames</strong></summary>
<br>
<img src="preview/motion-sheet.png" alt="Walk, Run, Sleep, and Slap Animation Frames" width="100%">
</details>

<details>
<summary><strong>5-Frame 3D Turn-Around, Dizzy Collapse &amp; Link Point Frames</strong></summary>
<br>
<img src="preview/dizzy-turn-sheet.png" alt="3D Turn-Around and Dizzy Collapse Frames" width="100%">
</details>

<details>
<summary><strong>Clicks, Drag Haul, Scroll Fall/Up &amp; Loading Frames</strong></summary>
<br>
<img src="preview/new-animations-sheet.png" alt="Click, Drag, Scroll, and Loading Animation Frames" width="100%">
</details>

> **Tip:** After cloning or downloading, double-click [`preview.html`](preview.html) to view all 46 cursors animating live in your browser with a Dark / Light background toggle.

---

## Requirements

- **OS:** Windows 10 or Windows 11 (64-bit)
- **Full Dynamic Install:** Built-in PowerShell 5.1+ and .NET Framework 4 (`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`, preinstalled on Windows) — no external installs required.
- **Optional (Rebuilding cursors from source):** [Node.js](https://nodejs.org/) 18+ (zero `npm` packages required).

---

## Installation

### Method 1 — Full Dynamic Install (Recommended)

Installs all 46 cursors, backs up your current Windows cursor settings, applies the **Pixel Cat** scheme live, and compiles & launches the **PixelCatWatcher** tray app for dynamic motion, clicks, drag, scroll, sleep, and dizzy animations.

1. **Download the repository** using Git (or click **Code → Download ZIP** and extract it):
   ```powershell
   git clone https://github.com/solikeij/pixel-cat-cursor.git
   cd pixel-cat-cursor
   ```

2. **Run the installer script in PowerShell:**
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\apply-cursor.ps1
   ```

3. **Optional flags:**
   ```powershell
   # Choose a different base size (32 = Compact, 48 = Large default, 64 = Extra Large)
   powershell -ExecutionPolicy Bypass -File .\scripts\apply-cursor.ps1 -CursorBaseSize 32
   powershell -ExecutionPolicy Bypass -File .\scripts\apply-cursor.ps1 -CursorBaseSize 64

   # Install the 15-role Windows cursor pack WITHOUT running the background tray watcher
   powershell -ExecutionPolicy Bypass -File .\scripts\apply-cursor.ps1 -NoWatcher
   ```

#### What `apply-cursor.ps1` does automatically
1. Copies all 46 cursor files into `%LOCALAPPDATA%\Cursors\PixelCat`.
2. Saves a one-time backup of your current cursor registry entries and `CursorBaseSize` to `%LOCALAPPDATA%\Cursors\PixelCat\backup-cursors.json`.
3. Registers and applies all 15 Windows cursor roles under `HKCU:\Control Panel\Cursors` and adds **Pixel Cat** to `HKCU:\Control Panel\Cursors\Schemes`.
4. Reloads cursors immediately via Win32 `SystemParametersInfo` (no sign-out required).
5. Compiles [`watcher/PixelCatWatcher.cs`](watcher/PixelCatWatcher.cs) locally with built-in Windows `csc.exe`, creates a `Pixel Cat Watcher.lnk` convenience shortcut, and starts the system-tray watcher via `explorer.exe`.

---

### Method 2 — Static Cursor Pack Only (`install.inf`)

If you prefer the standard Windows `.inf` installer without any background process:

1. Right-click [`install.inf`](install.inf) and choose **Install** (on Windows 11, click **Show more options → Install**) and approve the UAC prompt.
2. Press `Win + R`, type `main.cpl`, and press **Enter** to open **Mouse Properties**.
3. Open the **Pointers** tab, select **Pixel Cat** under **Scheme**, and click **Apply → OK**.

> **Note:** Static-only installation applies the 15 standard Windows cursor roles. Dynamic reactions (Walk/Run, 3D Turn, L/R/M Clicks, Drag Haul, Scroll Fall/Up, Idle Sleep, and Circular Spin Dizzy) require running `PixelCatWatcher` via Method 1.

---

## System Tray Controls

Once running, right-click the **Pixel Cat** icon in the Windows notification area (system tray) to control everything live:

| Menu Item | Description |
|---|---|
| **Status Header** | Displays the cat's live state (e.g., *Sitting*, *Walking*, *Running*, *Turning*, *Sleeping*, *Dizzy*) |
| **Walk / Run While Moving** | Toggle speed-reactive walk (`>= 45 px/s`), gallop (`>= 480 px/s`), and 5-frame 3D turns |
| **Idle Sleep (3s)** | Toggle curl-down sleep animation after 3 seconds without mouse activity |
| **Dizzy Collapse on Circular Spin** | Toggle collapse + dizzy stars when swirling the cursor in ~2.6 circles |
| **Click Animations (Left / Right / Middle)** | Toggle Left Slap, Right Bop, and Middle Pounce click reactions |
| **Drag Animation** | Toggle Drag Haul animation when holding & dragging with LMB |
| **Scroll Animation (Fall / Up)** | Toggle Scroll Down (Falling) and Scroll Up (Rising) reactions |
| **Cat Size** | Live switch between **Compact (32px)**, **Large (48px — Default)**, and **Extra Large (64px)** |
| **Start with Windows** | Adds/removes `PixelCatCursorWatcher` in `HKCU:\Software\Microsoft\Windows\CurrentVersion\Run` |
| **Test Triggers** | Preview **Sleep (4s)**, **Dizzy Collapse (3.5s)**, **Scroll Down (2.5s)**, or **Scroll Up (2.5s)** on demand |
| **Open 3D Cursor Preview** | Opens [`preview.html`](preview.html) in your default browser |
| **Restore Windows Default Cursors & Exit** | Stops the watcher, removes startup entry, and restores your original cursors |
| **Exit Watcher (Keep Pixel Cat)** | Closes the tray watcher while keeping the static 15-role Pixel Cat scheme active |

---

## Uninstall & Restore Original Cursors

- **From the tray:** Right-click the Pixel Cat tray icon → **Restore Windows Default Cursors & Exit**.
- **From PowerShell:**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\scripts\restore-cursor.ps1
  ```
  This stops `PixelCatWatcher`, removes the startup entry if enabled, restores your backed-up cursor scheme and size from `%LOCALAPPDATA%\Cursors\PixelCat\backup-cursors.json` (falling back to Windows Default Aero cursors if no backup exists), and reloads cursors immediately.
- **Optional cleanup:** Delete `%LOCALAPPDATA%\Cursors\PixelCat` afterward to remove the copied files completely.

---

## Complete 46-Cursor Animation Catalog

### Dynamic Watcher Animations (31 Cursors)

| Animation | Files | Frames | Trigger |
|---|---|---:|---|
| Normal Sit + Blink (L/R) | `cat_normal.ani`, `cat_normal_r.ani` | 5 | Default idle beside glowing red laser dot |
| Walk (L/R) | `cat_walk_l.ani`, `cat_walk_r.ani` | 8 | Cursor movement `>= 45 px/s` |
| Run / Gallop (L/R) | `cat_run_l.ani`, `cat_run_r.ani` | 8 | Brisk movement `>= 480 px/s` |
| 5-Frame 3D Turn-Around | `cat_turn_0.cur` – `cat_turn_4.cur` | 5 × 1 | Horizontal direction reversal |
| Sleep Enter (L/R) | `cat_sleep_enter.ani`, `cat_sleep_enter_r.ani` | 4 | Transition on hitting 3s idle |
| Curled Sleep `Zzz` (L/R) | `cat_sleep.ani`, `cat_sleep_r.ani` | 8 | Sustained idle nap |
| Dizzy Collapse (L/R) | `cat_dizzy_fall.ani`, `cat_dizzy_fall_r.ani` | 6 | Circular swirl (~2.6 continuous turns) |
| Dizzy on Floor (L/R) | `cat_dizzy.ani`, `cat_dizzy_r.ani` | 8 | Post-collapse sprawled stars loop |
| Link Select Point (L/R) | `cat_link.ani`, `cat_link_r.ani` | 6 | Hovering clickable links (`Hand`) |
| Left-Click Slap (L/R) | `cat_slap.ani`, `cat_slap_r.ani` | 4 | Left mouse button click |
| Right-Click Bop (L/R) | `cat_rclick.ani`, `cat_rclick_r.ani` | 4 | Right mouse button click |
| Middle-Click Pounce (L/R) | `cat_mclick.ani`, `cat_mclick_r.ani` | 4 | Middle mouse button click |
| Drag Haul (L/R) | `cat_drag.ani`, `cat_drag_r.ani` | 6 | Holding LMB and dragging `>= 10px` |
| Scroll Down — Falling (L/R) | `cat_scroll_down.ani`, `cat_scroll_down_r.ani` | 6 | Mouse wheel or touchpad scroll down |
| Scroll Up — Rising (L/R) | `cat_scroll_up.ani`, `cat_scroll_up_r.ani` | 6 | Mouse wheel or touchpad scroll up |

### Standard Windows System Roles (13 Additional + Arrow & Hand Above = All 15 Roles)

| Windows Role | File | Frames | Description |
|---|---|---:|---|
| Busy (`Wait`) | `cat_busy.ani` | 8 | 3D cat body with rotating sky-blue voxel loading cubes |
| Working in Background (`AppStarting`) | `cat_working.ani` | 6 | Sitting cat beside laser dot with orbiting loading cubes |
| Text Select (`IBeam`) | `cat_text.ani` | 2 | Compact cat-head I-beam cursor |
| Precision Select (`Crosshair`) | `cat_precision.cur` | 1 | Crisp voxel crosshair |
| Help Select (`Help`) | `cat_help.ani` | 4 | Curious cat with bobbing `?` |
| Unavailable (`No`) | `cat_unavailable.ani` | 4 | X-eyed cat with 3D red `X` |
| Move (`SizeAll`) | `cat_move.ani` | 4 | 3D leaping cat with 4-way arrows |
| Vertical Resize (`SizeNS`) | `cat_ns.ani` | 4 | Cat with up/down resize arrows |
| Horizontal Resize (`SizeWE`) | `cat_ew.ani` | 4 | Cat with left/right resize arrows |
| Diagonal Resize 1 (`SizeNWSE`) | `cat_nwse.ani` | 4 | Cat with NW–SE diagonal arrows |
| Diagonal Resize 2 (`SizeNESW`) | `cat_nesw.ani` | 4 | Cat with NE–SW diagonal arrows |
| Handwriting (`NWPen`) | `cat_pen.ani` | 4 | Cat with gold voxel pencil |
| Alternate Select (`UpArrow`) | `cat_alt.ani` | 2 | Cat with upward arrow |

---

## Rebuilding & Customizing From Source

Every cursor binary, preview sprite sheet, and `preview.html` is generated procedurally from [`scripts/build-cursors.mjs`](scripts/build-cursors.mjs) using pure Node.js (`node:fs`, `node:path`, `node:zlib`, `node:url`) with zero external packages.

```powershell
# Regenerate all 46 .ani/.cur files, preview/*.png sheets, and preview.html
node .\scripts\build-cursors.mjs

# Re-apply updated cursors and recompile PixelCatWatcher
powershell -ExecutionPolicy Bypass -File .\scripts\apply-cursor.ps1
```

You can edit `PALETTE` (voxel colors, laser dot glow, outline shade) or frame definitions in [`scripts/build-cursors.mjs`](scripts/build-cursors.mjs), or tune motion/idle/spin thresholds (`IDLE_SLEEP_MS`, `WALK_SPEED_PX_S`, `RUN_SPEED_PX_S`, `SPIN_RADIANS_TRIGGER`) in [`watcher/PixelCatWatcher.cs`](watcher/PixelCatWatcher.cs).

---

## Project Structure

```text
pixel-cat-cursor/
├── cursors/                  # 46 generated Windows cursor files (40 .ani + 6 .cur)
├── watcher/
│   └── PixelCatWatcher.cs    # Live C# Win32 system-tray animation engine (compiled on install)
├── scripts/
│   ├── apply-cursor.ps1      # 1-command installer, backup, registry setup & watcher launcher
│   ├── restore-cursor.ps1    # 1-command safe restore & watcher shutdown
│   └── build-cursors.mjs     # Zero-dependency Node.js procedural 3D voxel cursor generator
├── preview/                  # Animated demo GIF (demo.gif) & sprite sheets (dark/light)
├── brag-output/              # Launch video (brag.mp4), poster (brag.jpg), storyboard & copy
├── install.inf               # Optional static-only Windows INF cursor scheme installer
├── preview.html              # Self-contained animated browser preview of all 46 cursors
└── README.md
```

---

## Troubleshooting

- **PowerShell script execution blocked:** Use `-ExecutionPolicy Bypass` as shown in the install commands above (`powershell -ExecutionPolicy Bypass -File .\scripts\apply-cursor.ps1`).
- **Scroll animation doesn't trigger over Administrator windows:** Windows UIPI blocks standard-user mouse hooks from inspecting elevated windows. All normal desktop apps work out of the box; if you want reactions over elevated windows, launch the watcher elevated.
- **Cursor looks too large or too small on HiDPI displays:** Right-click the tray icon → **Cat Size** and switch between `32px`, `48px`, and `64px` live. The watcher automatically scales all 15 system roles to match your display DPI.
- **Watcher stops unexpectedly:** Check `%LOCALAPPDATA%\Cursors\PixelCat\watcher.log` for startup diagnostics (`raw`, `hook`, `syn` status), or re-run `.\scripts\apply-cursor.ps1`.
