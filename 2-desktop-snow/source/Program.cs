// ============================================================
//  Снежный Декабрь  (Snow December)
//  Snow falls on the desktop, piles up in drifts on the top
//  edges of windows and on the taskbar. Shake a window and
//  its drift falls off. Close a window and its snow drops.
//  The cursor leaves a trail in the snow. Everything is
//  click-through; the app never steals focus.
// ============================================================
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace SnowDecember
{
    #region Win32

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X, Y; }

    [StructLayout(LayoutKind.Sequential)]
    public struct SIZE { public int CX, CY; }

    [StructLayout(LayoutKind.Sequential)]
    public struct BLENDFUNCTION
    {
        public byte BlendOp;        // AC_SRC_OVER = 0
        public byte SourceConstantAlpha;
        public byte AlphaFormat;    // AC_SRC_ALPHA = 1
        public byte Flags;
    }

    static class N
    {
        public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr l);
        [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
        [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
        [DllImport("user32.dll")] public static extern IntPtr GetWindowLong(IntPtr h, int i);
        [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint u);
        [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
        [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
        [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
        [DllImport("user32.dll")]
        public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
        [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
        [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr h);
        [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr h, IntPtr dc);
        [DllImport("user32.dll")]
        public static extern bool UpdateLayeredWindow(IntPtr hwnd, IntPtr hdcDst,
            ref POINT pptDst, ref SIZE psize, IntPtr hdcSrc, ref POINT pptSrc,
            uint crKey, ref BLENDFUNCTION pblend, uint dwFlags);
        [DllImport("dwmapi.dll")]
        public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);

        public const int GWL_EXSTYLE = -20;
        public const int SM_CXVIRTUALSCREEN = 78, SM_CYVIRTUALSCREEN = 79;
        public const int SM_XVIRTUALSCREEN = 76, SM_YVIRTUALSCREEN = 77;
        public const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
        public const int GW_OWNER = 4;
        public const uint HWND_TOPMOST = 0xFFFFFFFF;
        public const uint SWP_NOACTIVATE = 0x0010, SWP_SHOWWINDOW = 0x0040;
        public const int SW_SHOWNOACTIVATE = 4;
    }

    #endregion

    #region Model

    struct Flake
    {
        public float X, Y, PX, PY;      // position & previous position (for landing tests)
        public float VX, VY;
        public float Size;              // radius, physical px
        public float Phase, SwayAmp;
        public bool Star;               // twinkling star flake
        public bool Fore;               // foreground flake: falls past window edges
        public float Term;              // terminal fall speed
    }

    // kind: 0 = snow clump (from a collapsed drift), 1 = hat falling, 2 = sparkle, 3 = shooting star
    struct Particle
    {
        public float X, Y, VX, VY;
        public float Size, Life, MaxLife, Rot, VRot;
        public int Kind;
    }

    struct HatState
    {
        public IntPtr Hwnd;
        public float FX;        // 0..1 along the window's top edge
        public float Rot;
        public float Born;
    }

    class TrackedWin
    {
        public IntPtr Hwnd;
        public string Title = "";
        public RECT R;
        public float[] Cells = new float[0];
        public const int CellW = 4;          // physical px per drift cell
        public const float Cap = 42f;        // max drift height, physical px
        public float LastX, LastY;           // last frame's top-left (for shake detection)
        public bool HasLast;
        public bool IsTray;
    }

    #endregion

    class OverlayForm : Form
    {
        // ---------- screen geometry ----------
        int _vsX, _vsY, _vsW, _vsH;
        const float SCALE = 0.5f;            // render at half resolution, ULW stretches it
        Bitmap _bmp;
        Graphics _g;

        // ---------- simulation ----------
        readonly List<Flake> _flakes = new List<Flake>();
        readonly List<Particle> _parts = new List<Particle>();
        readonly List<TrackedWin> _wins = new List<TrackedWin>();
        readonly List<HatState> _hats = new List<HatState>();
        readonly List<PointF> _trail = new List<PointF>();
        readonly List<float> _trailAge = new List<float>();

        float _t;                            // sim time, seconds
        float _wind;
        readonly Stopwatch _clock = Stopwatch.StartNew();
        float _lastFrameMs;
        float _refreshAcc;
        float _spawnAcc;
        float _hatTimer;
        float _shootTimer;
        float _sparkAcc;
        bool _paused;
        int _level = 3;                      // 1..6 snow intensity
        public int Level { get { return _level; } }

        readonly System.Windows.Forms.Timer _timer;
        bool _firstFrame = true;


        public Action<int> LevelChanged;

        public OverlayForm()
        {
            // virtual screen bounds (physical px; process is per-monitor DPI aware)
            _vsX = N.GetSystemMetrics(N.SM_XVIRTUALSCREEN);
            _vsY = N.GetSystemMetrics(N.SM_YVIRTUALSCREEN);
            _vsW = N.GetSystemMetrics(N.SM_CXVIRTUALSCREEN);
            _vsH = N.GetSystemMetrics(N.SM_CYVIRTUALSCREEN);

            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            Bounds = new Rectangle(_vsX, _vsY, _vsW, _vsH);
            TopMost = true;
            BackColor = Color.Black;

            int bw = Math.Max(2, (int)(_vsW * SCALE));
            int bh = Math.Max(2, (int)(_vsH * SCALE));
            _bmp = new Bitmap(bw, bh, PixelFormat.Format32bppArgb);
            _g = Graphics.FromImage(_bmp);

            _hatTimer = 60 + rnd.Next(90);
            _shootTimer = 20 + rnd.Next(30);

            _timer = new System.Windows.Forms.Timer { Interval = 15 };
            _timer.Tick += (s, e) => Tick();
            _timer.Start();
        }

        static readonly Random rnd = new Random();

        protected override CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                // WS_POPUP | WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE
                cp.Style = unchecked((int)0x80000000);   // WS_POPUP
                // WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE
                cp.ExStyle |= 0x00080000 | 0x00000020 | 0x00000080 | 0x08000000;
                return cp;
            }
        }

        public void ShowNoActivate()
        {
            N.ShowWindow(Handle, N.SW_SHOWNOACTIVATE);
            N.SetWindowPos(Handle, new IntPtr(-1), _vsX, _vsY, _vsW, _vsH,
                N.SWP_NOACTIVATE | N.SWP_SHOWWINDOW);
        }

        // ================================================================
        //  Public controls (tray)
        // ================================================================
        public void IncreaseSnow() { if (_level < 6) { _level++; FireLevel(); } }
        public void DecreaseSnow() { if (_level > 1) { _level--; FireLevel(); } }
        void FireLevel() { if (LevelChanged != null) LevelChanged(_level); }

        public void TogglePause()
        {
            _paused = !_paused;
            if (LevelChanged != null) LevelChanged(-_level);   // negative = paused marker
        }
        public bool IsPaused { get { return _paused; } }

        // ================================================================
        //  Main loop
        // ================================================================
        void Tick()
        {
            try { TickInner(); }
            catch { }   // a bad frame must never take the desktop down
        }

        void TickInner()
        {
            float now = _clock.ElapsedMilliseconds;
            float dt = _lastFrameMs == 0 ? 0.016f : (now - _lastFrameMs) / 1000f;
            _lastFrameMs = now;
            if (dt > 0.05f) dt = 0.05f;

            if (!_paused)
            {
                _t += dt;
                _refreshAcc += dt;
                if (_refreshAcc > 0.4f || _firstFrame) { _refreshAcc = 0; RefreshWindows(); }
                UpdateWindows(dt);
                SpawnFlakes(dt);
                UpdateFlakes(dt);
                UpdateParticles(dt);
                UpdateHats(dt);
                UpdateTrail(dt);
                RelaxDrifts();
            }
            Render();
            _firstFrame = false;
        }

        // ================================================================
        //  Window tracking
        // ================================================================
        N.EnumWindowsProc _enumCb;

        void RefreshWindows()
        {
            _enumCb = EnumOne;
            N.EnumWindows(_enumCb, IntPtr.Zero);
        }

        bool EnumOne(IntPtr h, IntPtr l)
        {
            if (h == Handle) return true;
            if (!N.IsWindowVisible(h) || N.IsIconic(h)) return true;

            var cls = new StringBuilder(64);
            N.GetClassName(h, cls, 64);
            string cname = cls.ToString();
            // shell + hidden fullscreen UWP hosts: they would swallow snow meant
            // for real windows (their "top edge" sits at the screen top)
            if (cname == "Progman" || cname == "WorkerW" ||
                cname == "Windows.UI.Core.CoreWindow" ||
                cname == "Microsoft.UI.Content.DesktopChildSiteBridge" ||
                cname == "XamlExplorerHostIslandWindow") return true;

            bool isTray = cname == "Shell_TrayWnd" || cname == "Shell_SecondaryTrayWnd";
            long ex = N.GetWindowLong(h, N.GWL_EXSTYLE).ToInt64();
            if (!isTray && (ex & 0x80) != 0) return true;              // tool windows
            if (!isTray && N.GetWindow(h, N.GW_OWNER) != IntPtr.Zero) return true;

            RECT r;
            if (N.DwmGetWindowAttribute(h, N.DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(RECT))) != 0)
            { N.GetWindowRect(h, out r); }
            if (r.Right - r.Left < 60 || r.Bottom - r.Top < 40) return true;
            if (r.Right < _vsX || r.Left > _vsX + _vsW || r.Bottom < _vsY || r.Top > _vsY + _vsH) return true;

            var sb = new StringBuilder(256);
            User32.GetWindowText(h, sb, sb.Capacity);

            lock (_wins)
            {
                TrackedWin w = _wins.Find(x => x.Hwnd == h);
                if (w == null)
                {
                    w = new TrackedWin();
                    w.Hwnd = h;
                    w.IsTray = isTray;
                    w.Title = sb.ToString();
                    w.R = r;
                    w.Cells = new float[Math.Max(1, (r.Right - r.Left) / TrackedWin.CellW)];
                }
                else
                {
                    w.R = r;
                    w.Title = sb.ToString();
                    Resample(w);
                }
                if (!_wins.Contains(w)) _wins.Add(w);
            }
            return true;
        }

        // remove vanished windows -> their snow drops down
        void UpdateWindows(float dt)
        {
            List<IntPtr> gone = null;
            lock (_wins)
            {
                foreach (var w in _wins)
                {
                    if (!N.IsWindow(w.Hwnd) || !N.IsWindowVisible(w.Hwnd) || N.IsIconic(w.Hwnd))
                    {
                        (gone ?? (gone = new List<IntPtr>())).Add(w.Hwnd);
                        continue;
                    }
                    RECT r;
                    if (N.DwmGetWindowAttribute(w.Hwnd, N.DWMWA_EXTENDED_FRAME_BOUNDS, out r,
                        Marshal.SizeOf(typeof(RECT))) != 0) continue;

                    // shake detection: fast movement flings the drift off
                    if (w.HasLast)
                    {
                        float dx = r.Left - w.LastX, dy = r.Top - w.LastY;
                        float dist = (float)Math.Sqrt(dx * dx + dy * dy);
                        if (dist > 14f) Crumble(w, 1.0f);
                    }
                    w.LastX = r.Left; w.LastY = r.Top; w.HasLast = true;
                    w.R = r;
                }
                if (gone != null)
                    foreach (var h in gone)
                    {
                        var w = _wins.Find(x => x.Hwnd == h);
                        if (w != null) { DropSnow(w); _wins.Remove(w); }
                    }
            }
        }

        void Resample(TrackedWin w)
        {
            int want = Math.Max(1, (w.R.Right - w.R.Left) / TrackedWin.CellW);
            if (want == w.Cells.Length) return;
            var old = w.Cells;
            var nw = new float[want];
            for (int i = 0; i < want; i++)
            {
                float fi = (float)i / Math.Max(1, want - 1) * (old.Length - 1);
                int i0 = (int)fi; float fr = fi - i0;
                nw[i] = old[Math.Min(i0, old.Length - 1)] * (1 - fr)
                       + old[Math.Min(i0 + 1, old.Length - 1)] * fr;
            }
            w.Cells = nw;
        }

        // turn a window's drift into falling clumps
        void Crumble(TrackedWin w, float spread)
        {
            int n = w.Cells.Length;
            for (int i = 0; i < n; i++)
            {
                float h = w.Cells[i];
                if (h < 0.6f) continue;
                int count = Math.Min(3, 1 + (int)(h / 4f));
                for (int k = 0; k < count; k++)
                {
                    if (rnd.Next(100) > 25 + h * 3) continue;
                    _parts.Add(new Particle
                    {
                        X = w.R.Left + i * TrackedWin.CellW + rnd.Next(-2, 3),
                        Y = w.R.Top - h + rnd.Next(0, (int)Math.Min(h, 4) + 1),
                        VX = (rnd.Next(2) == 0 ? -1 : 1) * rnd.Next(5, (int)(35 * spread) + 10),
                        VY = -rnd.Next(0, 40),
                        Size = 1.5f + rnd.NextFloat() * 2f,
                        Life = 0, MaxLife = 8, Kind = 0
                    });
                }
                w.Cells[i] = 0;
            }
            // hats on this window fall too
            for (int i = _hats.Count - 1; i >= 0; i--)
                if (_hats[i].Hwnd == w.Hwnd)
                {
                    var hs = _hats[i];
                    _parts.Add(new Particle
                    {
                        X = w.R.Left + hs.FX * (w.R.Right - w.R.Left),
                        Y = Math.Max(_vsY + 7, w.R.Top - 6),
                        VX = (rnd.Next(2) == 0 ? -1 : 1) * rnd.Next(10, 50),
                        VY = -rnd.Next(20, 60),
                        Size = 1, Life = 0, MaxLife = 8, Rot = hs.Rot,
                        VRot = rnd.NextFloat() * 4 - 2, Kind = 1
                    });
                    _hats.RemoveAt(i);
                }
        }

        void DropSnow(TrackedWin w)
        {
            Crumble(w, 0.35f);
        }

        // ================================================================
        //  Flakes
        // ================================================================
        bool HolidayGold
        {
            get
            {
                var d = DateTime.Now;
                return d.Month == 12 && d.Day >= 24 && d.Day <= 26;   // Christmas bonus
            }
        }

        void SpawnFlakes(float dt)
        {
            float rate = _level * 9f * (HolidayGold ? 1.4f : 1f);
            int cap = 60 + _level * 140;
            _spawnAcc += rate * dt;
            while (_spawnAcc >= 1f)
            {
                _spawnAcc -= 1f;
                if (_flakes.Count >= cap) return;
                _flakes.Add(NewFlake(
                    _vsX + rnd.NextFloat() * _vsW,
                    _vsY - 8 - rnd.NextFloat() * 30));
            }
        }

        Flake NewFlake(float x, float y)
        {
            var f = new Flake();
            f.X = x; f.Y = y; f.PX = x; f.PY = y;
            f.VX = 0; f.VY = 30 + rnd.NextFloat() * 50;
            f.Size = 1f + rnd.NextFloat() * 2.2f;
            f.Phase = rnd.NextFloat() * (float)Math.PI * 2;
            f.SwayAmp = 8 + rnd.NextFloat() * 22;
            f.Term = 45 + rnd.NextFloat() * 95;
            f.Star = rnd.Next(100) < (HolidayGold ? 14 : 7);
            // foreground snow: falls in front of everything, never lands on edges,
            // so the sky always shows falling snow even under maximized windows
            f.Fore = rnd.Next(100) < 35;
            return f;
        }

        void UpdateFlakes(float dt)
        {
            _wind = 14 * (float)Math.Sin(_t * 0.13) + 7 * (float)Math.Sin(_t * 0.37 + 2.0)
                  + (HolidayGold ? 4 : 0);

            POINT cur;
            bool haveCur = N.GetCursorPos(out cur);
            float cx = cur.X, cy = cur.Y;

            for (int i = _flakes.Count - 1; i >= 0; i--)
            {
                var f = _flakes[i];
                f.PX = f.X; f.PY = f.Y;

                float sway = f.SwayAmp * (float)Math.Sin(_t * 1.3 + f.Phase);
                f.VX += ((_wind + sway) - f.VX) * 2.2f * dt;
                f.VY += (f.Term - f.VY) * 1.4f * dt;

                // cursor pushes snow aside and leaves a trail
                if (haveCur)
                {
                    float dx = f.X - cx, dy = f.Y - cy;
                    float d2 = dx * dx + dy * dy;
                    if (d2 < 80f * 80f && d2 > 0.01f)
                    {
                        float d = (float)Math.Sqrt(d2);
                        float force = 320f * (1f - d / 80f);
                        f.VX += dx / d * force * dt * 8f;
                        f.VY += dy / d * force * dt * 8f;
                    }
                }

                f.X += f.VX * dt;
                f.Y += f.VY * dt;
                _flakes[i] = f;   // structs: write the modified copy back

                // landing on window / taskbar tops
                int winIdx = -1;
                bool landed = !f.Fore && TryLand(ref f, out winIdx);
                if (landed)
                {
                    AddToDrift(winIdx, f.X, f.Size);
                    _flakes.RemoveAt(i);
                    continue;
                }

                if (f.Y > _vsY + _vsH + 20 || f.X < _vsX - 60 || f.X > _vsX + _vsW + 60)
                    _flakes.RemoveAt(i);
            }
        }

        // returns index into _wins of the surface the flake landed on
        bool TryLand(ref Flake f, out int winIdx)
        {
            winIdx = -1;
            lock (_wins)
            {
                for (int i = 0; i < _wins.Count; i++)
                {
                    var w = _wins[i];
                    if (f.X < w.R.Left || f.X > w.R.Right) continue;
                    if (f.PY <= w.R.Top + 2 && f.Y >= w.R.Top && f.Y < w.R.Bottom)
                    { winIdx = i; return true; }
                }
            }
            return false;
        }

        void AddToDrift(int winIdx, float x, float size)
        {
            lock (_wins)
            {
                if (winIdx < 0 || winIdx >= _wins.Count) return;
                var w = _wins[winIdx];
                int idx = (int)((x - w.R.Left) / TrackedWin.CellW);
                if (idx < 0 || idx >= w.Cells.Length) return;
                if (w.Cells[idx] >= TrackedWin.Cap)
                {
                    // full: the flake bounces off
                    _parts.Add(new Particle
                    {
                        X = x, Y = w.R.Top - TrackedWin.Cap,
                        VX = (rnd.Next(2) == 0 ? -1 : 1) * rnd.Next(15, 45),
                        VY = -rnd.Next(20, 55),
                        Size = size, Life = 0, MaxLife = 8, Kind = 0
                    });
                    return;
                }
                w.Cells[idx] += 1.3f + size * 0.5f;
                if (w.Cells[idx] > TrackedWin.Cap) w.Cells[idx] = TrackedWin.Cap;
            }
        }

        // snow slowly spreads to neighbors (avalanche relaxation)
        void RelaxDrifts()
        {
            lock (_wins)
            {
                foreach (var w in _wins)
                {
                    var c = w.Cells;
                    for (int i = 0; i < c.Length; i++)
                    {
                        if (i > 0)
                        {
                            float d = c[i - 1] - c[i];
                            if (d > 1.2f) { float m = d * 0.015f; c[i - 1] -= m; c[i] += m; }
                        }
                        if (i < c.Length - 1)
                        {
                            float d = c[i + 1] - c[i];
                            if (d > 1.2f) { float m = d * 0.015f; c[i + 1] -= m; c[i] += m; }
                        }
                    }
                }
            }
        }

        // ================================================================
        //  Particles (clumps, hats, sparkles, shooting stars)
        // ================================================================
        void UpdateParticles(float dt)
        {
            POINT cur;
            bool haveCur = N.GetCursorPos(out cur);

            for (int i = _parts.Count - 1; i >= 0; i--)
            {
                var p = _parts[i];
                p.Life += dt;

                if (p.Kind == 0 || p.Kind == 1)      // clumps & hats: gravity
                {
                    p.VY += 380f * dt;
                    if (p.VY > 260f) p.VY = 260f;
                    p.X += p.VX * dt; p.Y += p.VY * dt;
                    p.Rot += p.VRot * dt;

                    // can land on other windows / taskbar
                    bool hit = false;
                    lock (_wins)
                    {
                        foreach (var w in _wins)
                        {
                            if (p.X < w.R.Left || p.X > w.R.Right) continue;
                            if (p.Y >= w.R.Top && p.Y < w.R.Top + 14 && p.VY > 0)
                            {
                                if (p.Kind == 0)
                                {
                                    int idx = (int)((p.X - w.R.Left) / TrackedWin.CellW);
                                    if (idx >= 0 && idx < w.Cells.Length && w.Cells[idx] < TrackedWin.Cap)
                                        w.Cells[idx] += 0.5f;
                                }
                                hit = true;
                                break;
                            }
                        }
                    }
                    if (hit || p.Y > _vsY + _vsH + 30 || p.Life > p.MaxLife)
                    { _parts.RemoveAt(i); continue; }
                }
                else if (p.Kind == 2)                 // sparkle: drifts, fades
                {
                    p.VY += 25f * dt;
                    p.X += p.VX * dt; p.Y += p.VY * dt;
                    if (p.Life > p.MaxLife) { _parts.RemoveAt(i); continue; }
                }
                else if (p.Kind == 3)                 // shooting star
                {
                    p.X += p.VX * dt; p.Y += p.VY * dt;
                    if (p.Life > p.MaxLife) { _parts.RemoveAt(i); continue; }
                }
                _parts[i] = p;   // structs: write the moved copy back
            }

            // cursor sparkles while moving
            if (haveCur && !_paused)
            {
                _sparkAcc += dt;
                if (_trail.Count > 2 && _sparkAcc > 0.05f)
                {
                    _sparkAcc = 0;
                    var head = _trail[_trail.Count - 1];
                    _parts.Add(new Particle
                    {
                        X = head.X + rnd.NextFloat() * 8 - 4,
                        Y = head.Y + rnd.NextFloat() * 8 - 4,
                        VX = rnd.NextFloat() * 20 - 10,
                        VY = rnd.NextFloat() * 14 - 20,
                        Size = 1f + rnd.NextFloat() * 1.6f,
                        Life = 0, MaxLife = 0.55f + rnd.NextFloat() * 0.3f,
                        Kind = 2
                    });
                }
            }

            // occasional shooting star (a little December magic)
            _shootTimer -= dt;
            if (_shootTimer <= 0)
            {
                _shootTimer = 35 + rnd.Next(45);
                float dir = rnd.Next(2) == 0 ? 1 : -1;
                _parts.Add(new Particle
                {
                    X = _vsX + _vsW * (0.2f + rnd.NextFloat() * 0.6f),
                    Y = _vsY + 20 + rnd.NextFloat() * _vsH * 0.25f,
                    VX = dir * (260 + rnd.NextFloat() * 160),
                    VY = 90 + rnd.NextFloat() * 60,
                    Size = 2f, Life = 0, MaxLife = 1.4f, Kind = 3
                });
            }
        }

        // ================================================================
        //  Hats (the surprise)
        // ================================================================
        void UpdateHats(float dt)
        {
            _hatTimer -= dt;
            if (_hatTimer <= 0)
            {
                _hatTimer = 100 + rnd.Next(120);
                if (_hats.Count < 3)
                {
                    lock (_wins)
                    {
                        // pick a random window that already has a decent drift
                        var cands = new List<TrackedWin>();
                        foreach (var w in _wins)
                        {
                            float sum = 0;
                            foreach (float c in w.Cells) sum += c;
                            if (sum / Math.Max(1, w.Cells.Length) > 1.0f) cands.Add(w);
                        }
                        if (cands.Count > 0)
                        {
                            var w = cands[rnd.Next(cands.Count)];
                            float fx = 0.1f + rnd.NextFloat() * 0.8f;
                            _hats.Add(new HatState
                            {
                                Hwnd = w.Hwnd, FX = fx,
                                Rot = (rnd.NextFloat() - 0.5f) * 0.5f,
                                Born = _t
                            });
                        }
                        else _hatTimer = 10f;   // nothing piled up yet: try again soon
                    }
                }
            }

            // hats whose window vanished fall away
            for (int i = _hats.Count - 1; i >= 0; i--)
            {
                var h = _hats[i];
                bool alive = false;
                lock (_wins) { alive = _wins.Exists(x => x.Hwnd == h.Hwnd); }
                if (!alive) _hats.RemoveAt(i);   // Crumble/DropSnow already spawned falling hats
            }
        }

        // ================================================================
        //  Cursor trail
        // ================================================================
        void UpdateTrail(float dt)
        {
            for (int i = 0; i < _trailAge.Count; i++) _trailAge[i] += dt;
            while (_trailAge.Count > 0 && _trailAge[0] > 0.9f)
            { _trailAge.RemoveAt(0); _trail.RemoveAt(0); }

            POINT cur;
            if (!N.GetCursorPos(out cur)) return;
            float cx = cur.X, cy = cur.Y;
            if (_trail.Count == 0)
            {
                _trail.Add(new PointF(cx, cy)); _trailAge.Add(0);
                return;
            }
            var last = _trail[_trail.Count - 1];
            float dx = cx - last.X, dy = cy - last.Y;
            if (dx * dx + dy * dy > 9)
            {
                _trail.Add(new PointF(cx, cy)); _trailAge.Add(0);
                if (_trail.Count > 26) { _trail.RemoveAt(0); _trailAge.RemoveAt(0); }
            }
        }

        // ================================================================
        //  Rendering
        // ================================================================
        void Render()
        {
            var g = _g;
            g.Clear(Color.Transparent);
            g.ResetTransform();
            g.SmoothingMode = SmoothingMode.AntiAlias;
            // GDI+ applies scale first, then translates in device space:
            // device = world*SCALE + (-vsOrigin*SCALE)  ==  (world - vsOrigin)*SCALE
            g.ScaleTransform(SCALE, SCALE);
            g.TranslateTransform(-_vsX * SCALE, -_vsY * SCALE);

            DrawDrifts(g);
            DrawHats(g);
            DrawParticles(g);
            DrawFlakes(g);
            DrawTrail(g);

            g.ResetTransform();
            Present();
        }

        void Present()
        {
            IntPtr hdcDst = N.GetDC(IntPtr.Zero);
            IntPtr hdcSrc = _g.GetHdc();
            try
            {
                var ptDst = new POINT { X = _vsX, Y = _vsY };
                var sz = new SIZE { CX = _vsW, CY = _vsH };
                var ptSrc = new POINT { X = 0, Y = 0 };
                var blit = new BLENDFUNCTION
                {
                    BlendOp = 0, SourceConstantAlpha = 255, AlphaFormat = 1, Flags = 0
                };
                N.UpdateLayeredWindow(Handle, hdcDst, ref ptDst, ref sz,
                    hdcSrc, ref ptSrc, 0, ref blit, 0);
            }
            finally
            {
                _g.ReleaseHdc(hdcSrc);
                N.ReleaseDC(IntPtr.Zero, hdcDst);
            }
        }

        void DrawDrifts(Graphics g)
        {
            lock (_wins)
            {
                foreach (var w in _wins)
                {
                    int n = w.Cells.Length;
                    if (n == 0) continue;
                    float maxH = 0;
                    foreach (float c in w.Cells) if (c > maxH) maxH = c;
                    if (maxH < 0.4f) continue;

                    const int step = 3;
                    int cols = (w.R.Right - w.R.Left) / step + 1;
                    var xs = new float[cols];
                    var ys = new float[cols];
                    for (int c = 0; c < cols; c++)
                    {
                        float px = w.R.Left + c * step;
                        float fi = (px - w.R.Left) / TrackedWin.CellW - 0.5f;
                        float h = SampleCells(w.Cells, fi);
                        xs[c] = px;
                        ys[c] = w.R.Top - h;
                    }
                    // smooth
                    var sy = new float[cols];
                    for (int c = 0; c < cols; c++)
                    {
                        float a = c > 0 ? ys[c - 1] : ys[c];
                        float b = c < cols - 1 ? ys[c + 1] : ys[c];
                        sy[c] = (a + 2f * ys[c] + b) / 4f;
                    }

                    using (var path = new GraphicsPath())
                    {
                        path.AddLine(xs[0], w.R.Top + 3, xs[0], sy[0]);
                        for (int c = 1; c < cols; c++)
                            path.AddLine(xs[c - 1], sy[c - 1], xs[c], sy[c]);
                        path.AddLine(xs[cols - 1], sy[cols - 1], xs[cols - 1], w.R.Top + 3);
                        path.CloseFigure();

                        using (var brush = new LinearGradientBrush(
                            new RectangleF(w.R.Left, w.R.Top - maxH - 4,
                                w.R.Right - w.R.Left, maxH + 10),
                            Color.FromArgb(255, 255, 255, 255),
                            Color.FromArgb(255, 224, 235, 250), 90f))
                        {
                            g.FillPath(brush, path);
                        }
                        using (var hl = new Pen(Color.FromArgb(150, 255, 255, 255), 1f))
                            g.DrawPath(hl, path);
                    }

                    // soft blue shadow right under the snow line
                    using (var sh = new Pen(Color.FromArgb(70, 160, 185, 220), 2f))
                    {
                        for (int c = 1; c < cols; c++)
                        {
                            if (sy[c] < w.R.Top - 0.5f)
                                g.DrawLine(sh, xs[c - 1], w.R.Top + 1.5f, xs[c], w.R.Top + 1.5f);
                        }
                    }
                }
            }
        }

        static float SampleCells(float[] cells, float fi)
        {
            if (cells.Length == 0) return 0;
            if (fi < 0) fi = 0;
            if (fi > cells.Length - 1) fi = cells.Length - 1;
            int i0 = (int)fi;
            float fr = fi - i0;
            float a = cells[i0];
            float b = i0 + 1 < cells.Length ? cells[i0 + 1] : a;
            return a * (1 - fr) + b * fr;
        }

        void DrawHats(Graphics g)
        {
            var st = g.Save();
            g.ResetTransform();   // hats draw in raw device pixels
            foreach (var h in _hats)
            {
                TrackedWin w = null;
                lock (_wins) { w = _wins.Find(tw => tw.Hwnd == h.Hwnd); }
                if (w == null) continue;
                float x = w.R.Left + h.FX * (w.R.Right - w.R.Left);
                float fi = (x - w.R.Left) / TrackedWin.CellW - 0.5f;
                float y = w.R.Top - SampleCells(w.Cells, fi) - 1;
                // windows glued to the screen top: keep the hat in view
                if (y < _vsY + 7) y = _vsY + 7;
                DrawHatDev(g, x, y, h.Rot);
            }
            g.Restore(st);
        }

        // tiny santa hat drawn in raw device pixels (no GDI+ transforms, they
        // compose in ways too tricky to reason about): red cone, white band,
        // white pompom, rotated by `rot` radians around its base
        void DrawHatDev(Graphics g, float wx, float wy, float rot)
        {
            // world px -> device px (same mapping as the world transform)
            float ox = (wx - _vsX) * SCALE;
            float oy = (wy - _vsY) * SCALE;
            float c = (float)Math.Cos(rot), s = (float)Math.Sin(rot);
            Func<float, float, PointF> P = delegate (float lx, float ly)
            {
                float rx = lx * c - ly * s;
                float ry = lx * s + ly * c;
                return new PointF(ox + rx * SCALE, oy + ry * SCALE);
            };
            using (var red = new SolidBrush(Color.FromArgb(255, 200, 40, 45)))
            using (var white = new SolidBrush(Color.FromArgb(255, 250, 250, 250)))
            {
                PointF[] cone = { P(-8, 4), P(8, 4), P(1, -11) };
                g.FillPolygon(red, cone);
                PointF[] band = { P(-9, 3), P(9, 3), P(9, 7), P(-9, 7) };
                g.FillPolygon(white, band);
                PointF pom = P(1.5f, -13);
                float pr = 3f * SCALE;
                g.FillEllipse(white, pom.X - pr, pom.Y - pr, pr * 2, pr * 2);
            }
        }

        void DrawParticles(Graphics g)
        {
            foreach (var p in _parts)
            {
                float lifeF = 1f - p.Life / p.MaxLife;
                if (p.Kind == 0)
                {
                    using (var b = new SolidBrush(Color.FromArgb((int)(235 * Math.Min(1, lifeF * 3)), 255, 255, 255)))
                        g.FillEllipse(b, p.X - p.Size, p.Y - p.Size, p.Size * 2, p.Size * 2);
                }
                else if (p.Kind == 1)
                {
                    var st = g.Save();
                    g.ResetTransform();
                    DrawHatDev(g, p.X, p.Y, p.Rot);
                    g.Restore(st);
                }
                else if (p.Kind == 2)
                {
                    DrawStar(g, p.X, p.Y, p.Size * (0.6f + lifeF),
                        Color.FromArgb((int)(220 * lifeF), HolidayGold ? 255 : 235,
                            HolidayGold ? 235 : 245, HolidayGold ? 170 : 255));
                }
                else if (p.Kind == 3)
                {
                    // shooting star with a fading tail
                    float tx = p.X - p.VX * 0.12f, ty = p.Y - p.VY * 0.12f;
                    using (var pen = new Pen(Color.FromArgb((int)(180 * lifeF), 255, 255, 255), 2f))
                    {
                        pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round;
                        g.DrawLine(pen, tx, ty, p.X, p.Y);
                    }
                    DrawStar(g, p.X, p.Y, 3f * lifeF + 1,
                        Color.FromArgb((int)(255 * lifeF), 255, 255, 255));
                }
            }
        }

        static void DrawStar(Graphics g, float x, float y, float r, Color col)
        {
            using (var pen = new Pen(col, Math.Max(1f, r * 0.5f)))
            {
                pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round;
                g.DrawLine(pen, x - r, y, x + r, y);
                g.DrawLine(pen, x, y - r, x, y + r);
                float d = r * 0.55f;
                using (var pen2 = new Pen(Color.FromArgb(col.A / 2, col.R, col.G, col.B), Math.Max(0.8f, r * 0.3f)))
                {
                    pen2.StartCap = LineCap.Round; pen2.EndCap = LineCap.Round;
                    g.DrawLine(pen2, x - d, y - d, x + d, y + d);
                    g.DrawLine(pen2, x - d, y + d, x + d, y - d);
                }
            }
        }

        void DrawFlakes(Graphics g)
        {
            foreach (var f in _flakes)
            {
                if (f.Star)
                {
                    float tw = 0.65f + 0.35f * (float)Math.Sin(_t * 4f + f.Phase);
                    Color col = HolidayGold
                        ? Color.FromArgb((int)(235 * tw), 255, 232, 160)
                        : Color.FromArgb((int)(235 * tw), 240, 248, 255);
                    DrawStar(g, f.X, f.Y, f.Size * 1.6f, col);
                }
                else
                {
                    using (var b = new SolidBrush(Color.FromArgb(235, 255, 255, 255)))
                        g.FillEllipse(b, f.X - f.Size, f.Y - f.Size, f.Size * 2, f.Size * 2);
                }
            }
        }

        void DrawTrail(Graphics g)
        {
            if (_trail.Count < 2) return;
            for (int i = 1; i < _trail.Count; i++)
            {
                float age = _trailAge[i];
                float k = Math.Max(0, 1 - age / 0.9f);
                if (k <= 0.02f) continue;
                using (var pen = new Pen(Color.FromArgb((int)(110 * k), 255, 255, 255), 3f + 8f * k))
                {
                    pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round;
                    g.DrawLine(pen, _trail[i - 1], _trail[i]);
                }
                using (var b = new SolidBrush(Color.FromArgb((int)(60 * k), 255, 255, 255)))
                {
                    float r = 4f + 10f * k;
                    g.FillEllipse(b, _trail[i].X - r, _trail[i].Y - r, r * 2, r * 2);
                }
                using (var b2 = new SolidBrush(Color.FromArgb((int)(150 * k), 255, 255, 255)))
                {
                    float r = 1.5f + 3f * k;
                    g.FillEllipse(b2, _trail[i].X - r, _trail[i].Y - r, r * 2, r * 2);
                }
            }
        }
    }

    // ================================================================
    //  Tray + application context
    // ================================================================
    class SnowApp : ApplicationContext
    {
        readonly OverlayForm _form;
        readonly NotifyIcon _tray;
        readonly Mutex _mutex;

        public SnowApp()
        {
            bool created;
            _mutex = new Mutex(true, "SnowDecember_SingleInstance_v1", out created);
            if (!created)
            {
                MessageBox.Show("Снежный Декабрь уже установлен! ❄", "Snow December",
                    MessageBoxButtons.OK, MessageBoxIcon.Information);
                ExitThread();
                return;
            }

            _form = new OverlayForm();
            _form.LevelChanged += level => UpdateTooltip();

            _tray = new NotifyIcon
            {
                Icon = MakeIcon(),
                ContextMenuStrip = BuildMenu(),
                Text = "Снежный Декабрь"
            };
            _tray.MouseClick += (s, e) =>
            {
                if (e.Button == MouseButtons.Left) _form.TogglePause();
                UpdateTooltip();
            };

            _form.ShowNoActivate();
            UpdateTooltip();
        }

        ContextMenuStrip BuildMenu()
        {
            var menu = new ContextMenuStrip();
            menu.Items.Add("❄  Больше снега", null, (s, e) => { _form.IncreaseSnow(); UpdateTooltip(); });
            menu.Items.Add("❄  Меньше снега", null, (s, e) => { _form.DecreaseSnow(); UpdateTooltip(); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Выход", null, (s, e) =>
            {
                _tray.Visible = false;
                _tray.Dispose();
                ExitThread();
            });
            return menu;
        }

        void UpdateTooltip()
        {
            if (_tray == null || _form == null) return;
            var d = DateTime.Now;
            string xmas = (d.Month == 12 && d.Day >= 24 && d.Day <= 26)
                ? "  ❄ С Рождеством!" : "";
            _tray.Text = _form.IsPaused
                ? "Снежный декабрь — пауза (ЛКМ: продолжить)" + xmas
                : "Снежный декабрь — снег " + _form.Level + "/6 (ЛКМ: пауза)" + xmas;
        }

        static Icon MakeIcon()
        {
            var bmp = new Bitmap(32, 32);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);
                using (var pen = new Pen(Color.White, 2.4f))
                {
                    pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round;
                    float cx = 16, cy = 16;
                    for (int i = 0; i < 6; i++)
                    {
                        double a = i * Math.PI / 3;
                        float tx = cx + (float)Math.Cos(a) * 13;
                        float ty = cy + (float)Math.Sin(a) * 13;
                        g.DrawLine(pen, cx, cy, tx, ty);
                        float bx = cx + (float)Math.Cos(a) * 7.5f;
                        float by = cy + (float)Math.Sin(a) * 7.5f;
                        foreach (double s in new double[] { -0.7, 0.7 })
                        {
                            float ba = (float)(a + s);
                            g.DrawLine(pen, bx, by,
                                bx + (float)Math.Cos(ba) * 4.5f, by + (float)Math.Sin(ba) * 4.5f);
                        }
                    }
                }
            }
            return Icon.FromHandle(bmp.GetHicon());
        }

        protected override void ExitThreadCore()
        {
            if (_tray != null) { _tray.Visible = false; _tray.Dispose(); }
            base.ExitThreadCore();
        }
    }

    static class Program
    {
        [STAThread]
        static void Main()
        {
            try { N.SetProcessDpiAwarenessContext((IntPtr)(-4)); } catch { }
            Application.EnableVisualStyles();
            Application.Run(new SnowApp());
        }
    }

    // Win32 GetWindowText for titles (debug/robustness)
    static class User32
    {
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
    }

    // small extension used above
    static class Ext
    {
        public static float NextFloat(this Random r)
        {
            return (float)r.NextDouble();
        }
    }
}