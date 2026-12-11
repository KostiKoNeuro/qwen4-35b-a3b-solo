# ❄ Снежный Декабрь / Snow December

A Windows 11 desktop companion that makes it snow on your whole workspace.
Snow falls across every monitor, **piles up in drifts on the top edges of your
windows and on the taskbar**, and the layer is completely click-through:
it never steals focus and never blocks a single click.

## Start it

```
"E:\1.ВИДОСЫ\AI youtube\Qwen4-35B-A3B solo\02-снег-на-рабочем-столе\runs\qwen4-35b-a3b\snow\SnowDecember.exe"
```

or just double-click `SnowDecember.exe`. A second start is ignored
(single instance). The icon lives in the notification tray.

## What it does

- **Snow falls** everywhere, with wind, sway, twinkling star-flakes and the
  occasional shooting star.
- **Drifts pile up** on the top edge of every visible window and on the
  taskbar; snow slowly settles and spreads into rounded drifts.
- **Shake a window** (drag it quickly, wiggle it) and its drift crumbles into
  falling clumps that land on whatever is below.
- **Close (or minimize) a window** and its snow drops down with it.
- **The cursor leaves a trail** in the snow: a soft glowing furrow plus a few
  sparkles, and nearby flakes get pushed aside.
- **Clicks pass through** the snow (WS_EX_TRANSPARENT layered window),
  the app **never takes focus** (WS_EX_NOACTIVATE) and stays out of Alt-Tab
  (WS_EX_TOOLWINDOW).

## Tray

- ❄ **Больше снега** — more snow (6 intensity levels)
- ❄ **Меньше снега** — less snow
- **Выход** — exit
- **Left-click** the tray icon — pause / resume the snowfall
- Tooltip shows the current intensity; on Windows 11 the icon may live in the
  hidden-icons overflow («Показать скрытые значки»).

## December surprises

- On **Dec 24–26** the snow turns golden-sparkly and the tray says
  «С Рождеством!» (heavier snowfall too).
- Now and then a **tiny Santa hat** settles on one of the drifts — shake that
  window and the hat falls off.
- Shooting stars streak by every half minute or so.

## Build from source

No .NET SDK needed — the built-in Framework compiler is enough:

```
build.cmd
```

It compiles `Program.cs` with `csc.exe` (.NET Framework 4.x, WinForms + GDI+,
no external dependencies) into `SnowDecember.exe`.

## Notes

- Multi-monitor aware: one layer covers the whole virtual screen.
- Per-monitor DPI aware (physical pixels everywhere).
- Hidden fullscreen shell/UWP host windows are excluded so they don't
  "swallow" snow that belongs to real windows.