using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace PixelCatWatcher
{
    internal static class Program
    {
        // Standard Win32 System Cursor IDs (OCR_*)
        private const uint OCR_NORMAL      = 32512;
        private const uint OCR_IBEAM       = 32513;
        private const uint OCR_WAIT        = 32514;
        private const uint OCR_CROSS       = 32515;
        private const uint OCR_UP          = 32516;
        private const uint OCR_SIZENWSE    = 32642;
        private const uint OCR_SIZENESW    = 32643;
        private const uint OCR_SIZEWE      = 32644;
        private const uint OCR_SIZENS      = 32645;
        private const uint OCR_SIZEALL     = 32646;
        private const uint OCR_NO          = 32648;
        private const uint OCR_HAND        = 32649;
        private const uint OCR_APPSTARTING = 32650;
        private const uint OCR_HELP        = 32651;

        private const uint IMAGE_CURSOR = 2;
        private const uint LR_LOADFROMFILE = 0x0010;
        private const uint SPI_SETCURSORS = 0x0057;
        private const uint SPI_SETCURSORSIZE = 0x2029;
        private const uint SPIF_UPDATEINIFILE = 0x01;
        private const uint SPIF_SENDCHANGE = 0x02;
        private const int VK_LBUTTON = 0x01;
        private const int VK_RBUTTON = 0x02;
        private const int VK_MBUTTON = 0x04;
        private const int WH_MOUSE_LL = 14;
        private const int WM_MOUSEWHEEL = 0x020A;
        private const int WM_INPUT = 0x00FF;
        private const uint WM_QUIT = 0x0012;
        private const uint RID_INPUT = 0x10000003;
        private const uint RIM_TYPEMOUSE = 0;
        private const uint RIDEV_INPUTSINK = 0x00000100;
        private const ushort RI_MOUSE_WHEEL = 0x0400;
        private const int SP_W = 0x10000308;
        private const int SP_Z = 0x1000030B;
        private const int SP_XDelta = 0x1000030C;
        private const int SP_YDelta = 0x1000030D;
        private const int SP_FingerState = 0x10000311;
        private const int SP_ExtraFingerState = 0x10000314;
        private const int SF_FingerPresent = 0x2000;
        private const string PTP_REG_PATH = @"Software\Microsoft\Windows\CurrentVersion\PrecisionTouchPad";
        private const string STARTUP_REG_PATH = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string STARTUP_VALUE_NAME = "PixelCatCursorWatcher";
        private const string CURSORS_REG_PATH = @"Control Panel\Cursors";
        private const string METRICS_REG_PATH = @"Control Panel\Desktop\WindowMetrics";

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT
        {
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MSG
        {
            public IntPtr hwnd;
            public uint message;
            public IntPtr wParam;
            public IntPtr lParam;
            public uint time;
            public POINT pt;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RAWINPUTDEVICE
        {
            public ushort usUsagePage;
            public ushort usUsage;
            public uint dwFlags;
            public IntPtr hwndTarget;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RAWINPUTHEADER
        {
            public uint dwType;
            public uint dwSize;
            public IntPtr hDevice;
            public IntPtr wParam;
        }

        [ComImport, Guid("9c042297-d1cd-4f0d-b1ab-9f48ad6a6dff")]
        private class SynAPICoClass { }

        [ComImport, Guid("41320763-f0ec-4b7f-9a2e-b4da92c80fe7"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ISynAPI
        {
            [PreserveSig] int Initialize();
            [PreserveSig] int FindDevice(int conn, int type, ref int handle);
            [PreserveSig] int CreateDevice(int handle, out ISynDevice dev);
        }

        [ComImport, Guid("e7d5f8ac-866c-4c8c-af5f-f28de4918647"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ISynDevice
        {
            [PreserveSig] int GetProperty(int spec, out int val);
            [PreserveSig] int GetBooleanProperty(int spec, out int val);
            [PreserveSig] int GetStringProperty(int spec, IntPtr buf, ref int len);
            [PreserveSig] int SetProperty(int spec, int val);
            [PreserveSig] int SetEventNotification(IntPtr hEvent);
            [PreserveSig] int CreatePacket(out ISynPacket pkt);
            [PreserveSig] int LoadPacket(ISynPacket pkt);
        }

        [ComImport, Guid("bf9d398b-f631-44b4-8ec0-d3fb3e388b62"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ISynPacket
        {
            [PreserveSig] int GetProperty(int spec, out int val);
        }

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool GetCursorPos(out POINT lpPoint);

        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr LoadImage(IntPtr hInst, string lpszName, uint uType, int cxDesired, int cyDesired, uint fuLoad);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr LoadCursorFromFile(string lpFileName);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool SetSystemCursor(IntPtr hcur, uint id);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool SystemParametersInfo(uint uiAction, uint uiParam, IntPtr pvParam, uint fWinIni);

        private delegate IntPtr LowLevelMouseProc(int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool DestroyIcon(IntPtr hIcon);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelMouseProc lpfn, IntPtr hMod, uint dwThreadId);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern bool UnhookWindowsHookEx(IntPtr hhk);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr GetModuleHandle(string lpModuleName);

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentThreadId();

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool PostThreadMessage(uint idThread, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

        [DllImport("user32.dll")]
        private static extern bool TranslateMessage(ref MSG lpMsg);

        [DllImport("user32.dll")]
        private static extern IntPtr DispatchMessage(ref MSG lpMsg);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool RegisterRawInputDevices(RAWINPUTDEVICE[] pRawInputDevices, uint uiNumDevices, uint cbSize);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint GetRawInputData(IntPtr hRawInput, uint uiCommand, IntPtr pData, ref uint pcbSize, uint cbSizeHeader);

        private sealed class RawInputWindow : NativeWindow, IDisposable
        {
            private const int RAW_BUF_SIZE = 128;
            private readonly Action<int> _onScroll;
            private readonly uint _headerSize;
            private IntPtr _rawBuf;
            private bool _disposed;

            public bool Registered { get; private set; }
            public int LastError { get; private set; }

            public RawInputWindow(Action<int> onScroll)
            {
                _onScroll = onScroll;
                _headerSize = (uint)Marshal.SizeOf(typeof(RAWINPUTHEADER));
                _rawBuf = Marshal.AllocHGlobal(RAW_BUF_SIZE);

                var cp = new CreateParams
                {
                    Caption = "PixelCatRawInput",
                    Parent = (IntPtr)(-3) // HWND_MESSAGE
                };
                CreateHandle(cp);

                var devices = new RAWINPUTDEVICE[1];
                devices[0].usUsagePage = 0x01;
                devices[0].usUsage = 0x02;
                devices[0].dwFlags = RIDEV_INPUTSINK;
                devices[0].hwndTarget = Handle;

                Registered = RegisterRawInputDevices(devices, 1, (uint)Marshal.SizeOf(typeof(RAWINPUTDEVICE)));
                if (!Registered)
                {
                    LastError = Marshal.GetLastWin32Error();
                }
            }

            protected override void WndProc(ref Message m)
            {
                if (m.Msg == WM_INPUT && _rawBuf != IntPtr.Zero)
                {
                    uint sz = RAW_BUF_SIZE;
                    uint read = GetRawInputData(m.LParam, RID_INPUT, _rawBuf, ref sz, _headerSize);
                    if (read != unchecked((uint)-1) && read >= _headerSize + 8)
                    {
                        uint dwType = (uint)Marshal.ReadInt32(_rawBuf, 0);
                        if (dwType == RIM_TYPEMOUSE)
                        {
                            int mouseOffset = (int)_headerSize;
                            ushort buttonFlags = unchecked((ushort)Marshal.ReadInt16(_rawBuf, mouseOffset + 4));
                            if ((buttonFlags & RI_MOUSE_WHEEL) != 0)
                            {
                                short delta = Marshal.ReadInt16(_rawBuf, mouseOffset + 6);
                                if (delta != 0)
                                {
                                    _onScroll(delta > 0 ? 1 : -1);
                                }
                            }
                        }
                    }
                    return;
                }
                base.WndProc(ref m);
            }

            public void Dispose()
            {
                if (_disposed) return;
                _disposed = true;
                if (Handle != IntPtr.Zero)
                {
                    DestroyHandle();
                }
                if (_rawBuf != IntPtr.Zero)
                {
                    Marshal.FreeHGlobal(_rawBuf);
                    _rawBuf = IntPtr.Zero;
                }
            }
        }

        private enum CatState
        {
            None,
            NormalLeft,
            NormalRight,
            WalkRight,
            WalkLeft,
            RunRight,
            RunLeft,
            Turning,
            SleepEnterLeft,
            SleepEnterRight,
            SleepLeft,
            SleepRight,
            DizzyFallLeft,
            DizzyFallRight,
            DizzyFloorLeft,
            DizzyFloorRight,
            LeftClickLeft,
            LeftClickRight,
            RightClickLeft,
            RightClickRight,
            MiddleClickLeft,
            MiddleClickRight,
            DragLeft,
            DragRight,
            ScrollDownLeft,
            ScrollDownRight,
            ScrollUpLeft,
            ScrollUpRight
        }

        private enum ClickKind
        {
            None,
            Left,
            Right,
            Middle
        }

        private struct Sample
        {
            public int X;
            public int Y;
            public long T;
        }

        private sealed class SampleRing
        {
            private readonly Sample[] _buf;
            private readonly int _mask;
            private int _head;
            private int _count;

            public SampleRing(int capacityPowerOfTwo)
            {
                _buf = new Sample[capacityPowerOfTwo];
                _mask = capacityPowerOfTwo - 1;
            }

            public int Count { get { return _count; } }

            public Sample this[int index]
            {
                get { return _buf[(_head + index) & _mask]; }
            }

            public void Add(Sample s)
            {
                if (_count == _buf.Length)
                {
                    _buf[_head] = s;
                    _head = (_head + 1) & _mask;
                }
                else
                {
                    _buf[(_head + _count) & _mask] = s;
                    _count++;
                }
            }

            public void PruneOlderThan(long minT)
            {
                while (_count > 0 && _buf[_head].T < minT)
                {
                    _head = (_head + 1) & _mask;
                    _count--;
                }
            }

            public void Clear()
            {
                _head = 0;
                _count = 0;
            }
        }

        private sealed class WatcherContext : ApplicationContext
        {
            private readonly string _cursorDir;
            private readonly string _normalLPath;
            private readonly string _normalRPath;
            private readonly string _walkRPath;
            private readonly string _walkLPath;
            private readonly string _runRPath;
            private readonly string _runLPath;
            private readonly string[] _turnPaths = new string[5];
            private readonly string _sleepEnterLPath;
            private readonly string _sleepEnterRPath;
            private readonly bool _hasSleepEnterL;
            private readonly bool _hasSleepEnterR;
            private readonly string _sleepLPath;
            private readonly string _sleepRPath;
            private readonly string _dizzyFallLPath;
            private readonly string _dizzyFallRPath;
            private readonly string _dizzyLPath;
            private readonly string _dizzyRPath;
            private readonly string _slapLPath;
            private readonly string _slapRPath;
            private readonly string _rclickLPath;
            private readonly string _rclickRPath;
            private readonly string _mclickLPath;
            private readonly string _mclickRPath;
            private readonly string _dragLPath;
            private readonly string _dragRPath;
            private readonly string _scrollDownLPath;
            private readonly string _scrollDownRPath;
            private readonly string _scrollUpLPath;
            private readonly string _scrollUpRPath;
            private readonly string _linkLPath;
            private readonly string _linkRPath;
            private readonly string _textPath;
            private readonly string _previewHtmlPath;
            private readonly string _restoreScriptPath;

            private readonly NotifyIcon _tray;
            private readonly ToolStripMenuItem _statusItem;
            private readonly ToolStripMenuItem _moveToggle;
            private readonly ToolStripMenuItem _idleToggle;
            private readonly ToolStripMenuItem _dizzyToggle;
            private readonly ToolStripMenuItem _clickToggle;
            private readonly ToolStripMenuItem _dragToggle;
            private readonly ToolStripMenuItem _scrollToggle;
            private readonly ToolStripMenuItem _startupToggle;
            private readonly ToolStripMenuItem _size32Item;
            private readonly ToolStripMenuItem _size48Item;
            private readonly ToolStripMenuItem _size64Item;
            private readonly System.Windows.Forms.Timer _timer;
            private readonly Stopwatch _clock = Stopwatch.StartNew();

            // Multi-channel global scroll detection:
            // 1. Win32 Raw Input (WM_INPUT / RIM_TYPEMOUSE / RIDEV_INPUTSINK)
            // 2. Dedicated background thread WH_MOUSE_LL (never blocks on LoadImage/SetSystemCursor)
            // 3. Passive Synaptics SMBus touchpad monitor (SynCOM.dll)
            private RawInputWindow _rawInput;
            private readonly LowLevelMouseProc _mouseProc;
            private Thread _hookThread;
            private uint _hookThreadId;
            private IntPtr _mouseHook = IntPtr.Zero;
            private int _hookError;
            private ISynAPI _synApi;
            private ISynDevice _synDev;
            private ISynPacket _synPkt;
            private AutoResetEvent _synEvent;
            private bool _synNaturalScroll = true;
            private string _synStatus = "none";

            private int _lastScrollDir;
            private int _scrollSeq;
            private int _processedScrollSeq;
            private int _activeScrollDir;
            private long _scrollUntilMs;

            private readonly SampleRing _spinSamples = new SampleRing(256);
            private readonly SampleRing _speedSamples = new SampleRing(256);
            private POINT _lastPos;
            private POINT _lmbDownPos;
            private long _lastMoveMs;
            private long _dizzyFallUntilMs;
            private long _dizzyUntilMs;
            private long _clickUntilMs;
            private ClickKind _activeClick = ClickKind.None;
            private long _walkHoldUntilMs;
            private long _runHoldUntilMs;
            private long _sleepEnterUntilMs;
            private long _forcedSleepUntilMs;
            private long _lastFlipMs;
            private bool _facingLeft = true;
            private bool _handFacingLeft = true;
            private bool _handOverridden;
            private bool _ibeamOverridden;
            private bool _prevLeftDown;
            private bool _prevRightDown;
            private bool _prevMiddleDown;
            private bool _dragging;
            private CatState _state = CatState.None;
            private int _targetCursorPx = 64;
            private IntPtr _trayIconHandle = IntPtr.Zero;

            // Fluid 5-frame 3D Turn-Around state (0 = facing Right, 4 = facing Left)
            private bool _turning;
            private int _turnPos = 4;
            private int _turnTarget = 4;

            // Tunables (responsive on both mouse and laptop touchpad)
            private const long IDLE_SLEEP_MS = 3000;          // 3s without movement -> curl down & sleep
            private const long SLEEP_ENTER_MS = 450;          // 4-frame curl-down transition into sleep
            private const long SPEED_WINDOW_MS = 115;         // snappy rolling speed & direction window
            private const double WALK_SPEED_PX_S = 45.0;      // even gentle glides -> walk!
            private const double RUN_SPEED_PX_S = 480.0;      // brisk cursor movement -> run/gallop!
            private const long WALK_HOLD_MS = 190;            // smooth hysteresis before sitting
            private const long RUN_HOLD_MS = 210;             // smooth hysteresis before slowing to walk
            private const long FLIP_DEBOUNCE_MS = 100;        // smooth left/right flip without jitter
            private const long SPIN_WINDOW_MS = 2200;         // look back 2.2s for intentional circular motion
            private const double SPIN_RADIANS_TRIGGER = 16.5; // ~2.6 continuous circles in same direction
            private const double SPIN_MIN_PATH_PX = 900.0;    // sustained circular swirl
            private const int SPIN_MIN_BOX_PX = 55;           // prevent micro jitter
            private const long SPIN_MIN_DURATION_MS = 950;    // require ~1s sustained swirling
            private const int SPIN_MIN_SAMPLES = 24;          // minimum samples for spin detection
            private const long DIZZY_FALL_MS = 440;           // 6-frame collapse onto the floor
            private const long DIZZY_TOTAL_MS = 3200;         // collapse + sprawled dizzy on floor
            private const long LEFT_CLICK_MS = 280;           // crisp left-click slap pulse
            private const long RIGHT_CLICK_MS = 300;          // right-click animation pulse
            private const long MIDDLE_CLICK_MS = 320;         // middle-click animation pulse
            private const int DRAG_THRESHOLD_PX = 10;         // LMB drag start threshold
            private const long SCROLL_HOLD_MS = 520;          // scroll animation hold duration

            public WatcherContext(string cursorDir, string previewHtmlPath, string restoreScriptPath)
            {
                _cursorDir = cursorDir;
                _normalLPath     = Path.Combine(cursorDir, "cat_normal.ani");
                _normalRPath     = Path.Combine(cursorDir, "cat_normal_r.ani");
                _walkRPath       = Path.Combine(cursorDir, "cat_walk_r.ani");
                _walkLPath       = Path.Combine(cursorDir, "cat_walk_l.ani");
                _runRPath        = Path.Combine(cursorDir, "cat_run_r.ani");
                _runLPath        = Path.Combine(cursorDir, "cat_run_l.ani");
                for (int i = 0; i < 5; i++) _turnPaths[i] = Path.Combine(cursorDir, "cat_turn_" + i + ".cur");
                _sleepEnterLPath = Path.Combine(cursorDir, "cat_sleep_enter.ani");
                _sleepEnterRPath = Path.Combine(cursorDir, "cat_sleep_enter_r.ani");
                _hasSleepEnterL  = File.Exists(_sleepEnterLPath);
                _hasSleepEnterR  = File.Exists(_sleepEnterRPath);
                _sleepLPath      = Path.Combine(cursorDir, "cat_sleep.ani");
                _sleepRPath      = Path.Combine(cursorDir, "cat_sleep_r.ani");
                _dizzyFallLPath  = Path.Combine(cursorDir, "cat_dizzy_fall.ani");
                _dizzyFallRPath  = Path.Combine(cursorDir, "cat_dizzy_fall_r.ani");
                _dizzyLPath      = Path.Combine(cursorDir, "cat_dizzy.ani");
                _dizzyRPath      = Path.Combine(cursorDir, "cat_dizzy_r.ani");
                _slapLPath       = Path.Combine(cursorDir, "cat_slap.ani");
                _slapRPath       = Path.Combine(cursorDir, "cat_slap_r.ani");
                _rclickLPath     = Path.Combine(cursorDir, "cat_rclick.ani");
                _rclickRPath     = Path.Combine(cursorDir, "cat_rclick_r.ani");
                _mclickLPath     = Path.Combine(cursorDir, "cat_mclick.ani");
                _mclickRPath     = Path.Combine(cursorDir, "cat_mclick_r.ani");
                _dragLPath       = Path.Combine(cursorDir, "cat_drag.ani");
                _dragRPath       = Path.Combine(cursorDir, "cat_drag_r.ani");
                _scrollDownLPath = Path.Combine(cursorDir, "cat_scroll_down.ani");
                _scrollDownRPath = Path.Combine(cursorDir, "cat_scroll_down_r.ani");
                _scrollUpLPath   = Path.Combine(cursorDir, "cat_scroll_up.ani");
                _scrollUpRPath   = Path.Combine(cursorDir, "cat_scroll_up_r.ani");
                _linkLPath       = Path.Combine(cursorDir, "cat_link.ani");
                _linkRPath       = Path.Combine(cursorDir, "cat_link_r.ani");
                _textPath        = Path.Combine(cursorDir, "cat_text.ani");
                _previewHtmlPath = previewHtmlPath;
                _restoreScriptPath = restoreScriptPath;

                GetCursorPos(out _lastPos);
                _lastMoveMs = _clock.ElapsedMilliseconds;

                // Build Tray Menu
                var menu = new ContextMenuStrip();
                _statusItem = new ToolStripMenuItem("Pixel Cat 3D — Sitting") { Enabled = false };
                _moveToggle = new ToolStripMenuItem("Walk / Run While Moving") { Checked = true, CheckOnClick = true };
                _idleToggle = new ToolStripMenuItem("Idle Sleep (3s)") { Checked = true, CheckOnClick = true };
                _dizzyToggle = new ToolStripMenuItem("Dizzy Collapse on Circular Spin") { Checked = true, CheckOnClick = true };
                _clickToggle = new ToolStripMenuItem("Click Animations (Left / Right / Middle)") { Checked = true, CheckOnClick = true };
                _dragToggle = new ToolStripMenuItem("Drag Animation") { Checked = true, CheckOnClick = true };
                _scrollToggle = new ToolStripMenuItem("Scroll Animation (Fall / Up)") { Checked = true, CheckOnClick = true };
                _startupToggle = new ToolStripMenuItem("Start with Windows") { Checked = IsStartupEnabled(), CheckOnClick = true };
                _startupToggle.Click += (s, e) => SetStartupEnabled(_startupToggle.Checked);

                var sizeMenu = new ToolStripMenuItem("Cat Size");
                _size32Item = new ToolStripMenuItem("Compact (32px)");
                _size48Item = new ToolStripMenuItem("Large (48px — Default)");
                _size64Item = new ToolStripMenuItem("Extra Large (64px)");
                _size32Item.Click += (s, e) => ApplyCursorSize(32);
                _size48Item.Click += (s, e) => ApplyCursorSize(48);
                _size64Item.Click += (s, e) => ApplyCursorSize(64);
                sizeMenu.DropDownItems.Add(_size32Item);
                sizeMenu.DropDownItems.Add(_size48Item);
                sizeMenu.DropDownItems.Add(_size64Item);
                RefreshSizeChecks();

                var testSleep = new ToolStripMenuItem("Test: Sleep (4s)");
                testSleep.Click += (s, e) =>
                {
                    long now = _clock.ElapsedMilliseconds;
                    _forcedSleepUntilMs = now + 4000;
                    _turning = false;
                    bool hasEnter = _facingLeft ? _hasSleepEnterL : _hasSleepEnterR;
                    if (hasEnter)
                    {
                        _sleepEnterUntilMs = now + SLEEP_ENTER_MS;
                        TransitionTo(_facingLeft ? CatState.SleepEnterLeft : CatState.SleepEnterRight);
                    }
                    else
                    {
                        _sleepEnterUntilMs = 0;
                        TransitionTo(_facingLeft ? CatState.SleepLeft : CatState.SleepRight);
                    }
                };

                var testDizzy = new ToolStripMenuItem("Test: Dizzy Collapse on Floor (3.5s)");
                testDizzy.Click += (s, e) =>
                {
                    long now = _clock.ElapsedMilliseconds;
                    _turning = false;
                    _dizzyFallUntilMs = now + DIZZY_FALL_MS;
                    _dizzyUntilMs = now + 3500;
                    TransitionTo(_facingLeft ? CatState.DizzyFallLeft : CatState.DizzyFallRight);
                };

                var testScrollDown = new ToolStripMenuItem("Test: Scroll Down (2.5s)");
                testScrollDown.Click += (s, e) =>
                {
                    long now = _clock.ElapsedMilliseconds;
                    _turning = false;
                    _forcedSleepUntilMs = 0;
                    _sleepEnterUntilMs = 0;
                    _dizzyUntilMs = 0;
                    _dizzyFallUntilMs = 0;
                    _activeScrollDir = -1;
                    _scrollUntilMs = now + 2500;
                    TransitionTo(_facingLeft ? CatState.ScrollDownLeft : CatState.ScrollDownRight);
                };

                var testScrollUp = new ToolStripMenuItem("Test: Scroll Up (2.5s)");
                testScrollUp.Click += (s, e) =>
                {
                    long now = _clock.ElapsedMilliseconds;
                    _turning = false;
                    _forcedSleepUntilMs = 0;
                    _sleepEnterUntilMs = 0;
                    _dizzyUntilMs = 0;
                    _dizzyFallUntilMs = 0;
                    _activeScrollDir = 1;
                    _scrollUntilMs = now + 2500;
                    TransitionTo(_facingLeft ? CatState.ScrollUpLeft : CatState.ScrollUpRight);
                };

                var openPreview = new ToolStripMenuItem("Open 3D Cursor Preview");
                openPreview.Click += (s, e) =>
                {
                    if (!string.IsNullOrEmpty(_previewHtmlPath) && File.Exists(_previewHtmlPath))
                    {
                        Process.Start(new ProcessStartInfo(_previewHtmlPath) { UseShellExecute = true });
                    }
                };

                var restoreDefaults = new ToolStripMenuItem("Restore Windows Default Cursors & Exit");
                restoreDefaults.Click += (s, e) => RestoreAndExit();

                var exitItem = new ToolStripMenuItem("Exit Watcher (Keep Pixel Cat)");
                exitItem.Click += (s, e) => ExitCleanly();

                menu.Items.Add(_statusItem);
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add(_moveToggle);
                menu.Items.Add(_idleToggle);
                menu.Items.Add(_dizzyToggle);
                menu.Items.Add(_clickToggle);
                menu.Items.Add(_dragToggle);
                menu.Items.Add(_scrollToggle);
                menu.Items.Add(sizeMenu);
                menu.Items.Add(_startupToggle);
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add(testSleep);
                menu.Items.Add(testDizzy);
                menu.Items.Add(testScrollDown);
                menu.Items.Add(testScrollUp);
                if (!string.IsNullOrEmpty(_previewHtmlPath) && File.Exists(_previewHtmlPath))
                {
                    menu.Items.Add(openPreview);
                }
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add(restoreDefaults);
                menu.Items.Add(exitItem);

                _tray = new NotifyIcon
                {
                    Icon = BuildCatTrayIcon(out _trayIconHandle),
                    Text = "Pixel Cat 3D Cursor Watcher",
                    ContextMenuStrip = menu,
                    Visible = true
                };

                SystemEvents.SessionEnding += (s, e) =>
                {
                    CleanupInputs();
                    RestoreRegistryCursors();
                };

                // Channel 1: Win32 Raw Input (WM_INPUT / RIM_TYPEMOUSE / RIDEV_INPUTSINK)
                string rawStatus;
                try
                {
                    _rawInput = new RawInputWindow(RecordScroll);
                    rawStatus = _rawInput.Registered ? "ok" : ("err:" + _rawInput.LastError);
                }
                catch (Exception ex)
                {
                    rawStatus = "err:" + ex.GetType().Name;
                }

                // Channel 2: Dedicated background thread WH_MOUSE_LL wheel hook
                _mouseProc = MouseHookCallback;
                StartHookThread();
                string hookStatus = _mouseHook != IntPtr.Zero ? "ok" : ("err:" + _hookError);

                // Channel 3: Passive Synaptics SMBus touchpad monitor (SynCOM.dll)
                InitSynaptics();

                // Synchronize ALL 15 Windows cursor roles to exact _targetCursorPx so Link/Text/Busy/Resize
                // NEVER shrink relative to the Normal/Walk/Run cat!
                ApplyAllSystemRolesAtTargetSize();
                TransitionTo(CatState.NormalLeft);

                _timer = new System.Windows.Forms.Timer { Interval = 30 }; // ~33 Hz
                _timer.Tick += OnTick;
                _timer.Start();

                LogOverwrite("Started PID=" + Process.GetCurrentProcess().Id
                    + " targetPx=" + _targetCursorPx
                    + " raw=" + rawStatus
                    + " hook=" + hookStatus
                    + " syn=" + _synStatus);
            }

            private void RecordScroll(int dir)
            {
                Interlocked.Exchange(ref _lastScrollDir, dir);
                Interlocked.Increment(ref _scrollSeq);
            }

            private void StartHookThread()
            {
                var ready = new ManualResetEvent(false);
                _hookThread = new Thread(() =>
                {
                    try
                    {
                        _hookThreadId = GetCurrentThreadId();
                        IntPtr hook = SetWindowsHookEx(WH_MOUSE_LL, _mouseProc, GetModuleHandle(null), 0);
                        _mouseHook = hook;
                        if (hook == IntPtr.Zero)
                        {
                            _hookError = Marshal.GetLastWin32Error();
                            try { ready.Set(); } catch (ObjectDisposedException) { }
                            return;
                        }
                        try { ready.Set(); } catch (ObjectDisposedException) { }
                        MSG msg;
                        while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0)
                        {
                            TranslateMessage(ref msg);
                            DispatchMessage(ref msg);
                        }
                    }
                    finally
                    {
                        try { ready.Set(); } catch (ObjectDisposedException) { }
                        IntPtr toUnhook = Interlocked.Exchange(ref _mouseHook, IntPtr.Zero);
                        if (toUnhook != IntPtr.Zero)
                        {
                            UnhookWindowsHookEx(toUnhook);
                        }
                    }
                });
                _hookThread.IsBackground = true;
                _hookThread.Name = "PixelCatMouseHook";
                _hookThread.Start();
                ready.WaitOne(1000);
                ready.Dispose();
            }

            private IntPtr MouseHookCallback(int nCode, IntPtr wParam, IntPtr lParam)
            {
                if (nCode >= 0 && wParam == (IntPtr)WM_MOUSEWHEEL)
                {
                    int mouseData = Marshal.ReadInt32(lParam, 8);
                    short delta = (short)((mouseData >> 16) & 0xFFFF);
                    if (delta != 0)
                    {
                        RecordScroll(delta > 0 ? 1 : -1);
                    }
                }
                return CallNextHookEx(_mouseHook, nCode, wParam, lParam);
            }

            private void InitSynaptics()
            {
                ISynAPI api = null;
                ISynDevice dev = null;
                ISynPacket pkt = null;
                AutoResetEvent ev = null;
                try
                {
                    api = (ISynAPI)new SynAPICoClass();
                    if (api.Initialize() != 0) { ReleaseCom(ref api); return; }

                    int handle = -1;
                    if (api.FindDevice(0, 2, ref handle) != 0 || handle < 0)
                    {
                        ReleaseCom(ref api);
                        return;
                    }

                    if (api.CreateDevice(handle, out dev) != 0 || dev == null)
                    {
                        ReleaseCom(ref api);
                        return;
                    }

                    if (dev.CreatePacket(out pkt) != 0 || pkt == null)
                    {
                        ReleaseCom(ref dev);
                        ReleaseCom(ref api);
                        return;
                    }

                    ev = new AutoResetEvent(false);
                    if (dev.SetEventNotification(ev.SafeWaitHandle.DangerousGetHandle()) != 0)
                    {
                        ev.Dispose();
                        ReleaseCom(ref pkt);
                        ReleaseCom(ref dev);
                        ReleaseCom(ref api);
                        return;
                    }

                    _synNaturalScroll = ReadSynapticsNaturalScroll();
                    _synApi = api;
                    _synDev = dev;
                    _synPkt = pkt;
                    _synEvent = ev;
                    _synStatus = "ok";
                }
                catch
                {
                    if (ev != null) { try { ev.Dispose(); } catch { } }
                    ReleaseCom(ref pkt);
                    ReleaseCom(ref dev);
                    ReleaseCom(ref api);
                    _synStatus = "none";
                }
            }

            private static bool ReadSynapticsNaturalScroll()
            {
                try
                {
                    using (var key = Registry.CurrentUser.OpenSubKey(PTP_REG_PATH, false))
                    {
                        if (key != null)
                        {
                            object val = key.GetValue("ScrollDirection");
                            if (val is int)
                            {
                                return ((int)val) == 0;
                            }
                        }
                    }
                }
                catch { }
                return true;
            }

            private void PollSynaptics(bool moved)
            {
                if (_synEvent == null || _synDev == null || _synPkt == null) return;
                try
                {
                    if (!_synEvent.WaitOne(0)) return;

                    int sumX = 0;
                    int sumY = 0;
                    int twoFingerPackets = 0;

                    for (int i = 0; i < 64; i++)
                    {
                        if (_synDev.LoadPacket(_synPkt) != 0) break;

                        int w, z, fingerState, extraFinger, xDelta, yDelta;
                        _synPkt.GetProperty(SP_W, out w);
                        _synPkt.GetProperty(SP_Z, out z);
                        _synPkt.GetProperty(SP_FingerState, out fingerState);
                        _synPkt.GetProperty(SP_ExtraFingerState, out extraFinger);
                        _synPkt.GetProperty(SP_XDelta, out xDelta);
                        _synPkt.GetProperty(SP_YDelta, out yDelta);

                        bool touching = (z > 0) || ((fingerState & SF_FingerPresent) != 0);
                        int fCount = extraFinger & 0xFF;
                        bool twoFingers = touching && (fCount == 2 || (fCount == 0 && w == 0));
                        if (twoFingers)
                        {
                            sumX += xDelta;
                            sumY += yDelta;
                            twoFingerPackets++;
                        }
                    }

                    if (twoFingerPackets > 0 && !moved && Math.Abs(sumY) >= 4 && Math.Abs(sumY) >= Math.Abs(sumX))
                    {
                        int dir = (sumY > 0) ? (_synNaturalScroll ? -1 : 1) : (_synNaturalScroll ? 1 : -1);
                        RecordScroll(dir);
                    }
                }
                catch { }
            }

            private static void ReleaseCom<T>(ref T obj) where T : class
            {
                if (obj != null)
                {
                    try { Marshal.FinalReleaseComObject(obj); } catch { }
                    obj = null;
                }
            }

            private void CleanupInputs()
            {
                if (_rawInput != null)
                {
                    try { _rawInput.Dispose(); } catch { }
                    _rawInput = null;
                }

                uint tid = _hookThreadId;
                _hookThreadId = 0;
                if (tid != 0)
                {
                    PostThreadMessage(tid, WM_QUIT, IntPtr.Zero, IntPtr.Zero);
                }
                if (_hookThread != null)
                {
                    if (_hookThread.IsAlive)
                    {
                        _hookThread.Join(500);
                    }
                    _hookThread = null;
                }
                IntPtr leftoverHook = Interlocked.Exchange(ref _mouseHook, IntPtr.Zero);
                if (leftoverHook != IntPtr.Zero)
                {
                    UnhookWindowsHookEx(leftoverHook);
                }

                if (_synDev != null)
                {
                    try { _synDev.SetEventNotification(IntPtr.Zero); } catch { }
                }
                ReleaseCom(ref _synPkt);
                ReleaseCom(ref _synDev);
                ReleaseCom(ref _synApi);
                if (_synEvent != null)
                {
                    try { _synEvent.Dispose(); } catch { }
                    _synEvent = null;
                }
            }

            private int ComputeTargetCursorPx()
            {
                int baseSize = 48;
                int dpi = 96;
                try
                {
                    using (var key = Registry.CurrentUser.OpenSubKey(CURSORS_REG_PATH, false))
                    {
                        if (key != null && key.GetValue("CursorBaseSize") is int)
                            baseSize = (int)key.GetValue("CursorBaseSize");
                    }
                    using (var mkey = Registry.CurrentUser.OpenSubKey(METRICS_REG_PATH, false))
                    {
                        if (mkey != null && mkey.GetValue("AppliedDPI") is int)
                            dpi = (int)mkey.GetValue("AppliedDPI");
                    }
                }
                catch { }
                int scaled = (int)Math.Round(baseSize * (dpi / 96.0));
                if (scaled <= 40) return 32;
                if (scaled <= 80) return 64;
                if (scaled <= 112) return 96;
                return 128;
            }

            private void SetRoleCursor(uint ocrId, string filePath)
            {
                if (!File.Exists(filePath)) return;
                IntPtr hCur = LoadImage(IntPtr.Zero, filePath, IMAGE_CURSOR, _targetCursorPx, _targetCursorPx, LR_LOADFROMFILE);
                if (hCur == IntPtr.Zero) hCur = LoadCursorFromFile(filePath);
                if (hCur != IntPtr.Zero)
                {
                    SetSystemCursor(hCur, ocrId);
                }
            }

            private void ApplyAllSystemRolesAtTargetSize()
            {
                SetRoleCursor(OCR_HAND,        _facingLeft ? _linkLPath : _linkRPath);
                _handFacingLeft = _facingLeft;
                SetRoleCursor(OCR_IBEAM,       _textPath);
                SetRoleCursor(OCR_WAIT,        Path.Combine(_cursorDir, "cat_busy.ani"));
                SetRoleCursor(OCR_APPSTARTING, Path.Combine(_cursorDir, "cat_working.ani"));
                SetRoleCursor(OCR_CROSS,       Path.Combine(_cursorDir, "cat_precision.cur"));
                SetRoleCursor(OCR_HELP,        Path.Combine(_cursorDir, "cat_help.ani"));
                SetRoleCursor(OCR_NO,          Path.Combine(_cursorDir, "cat_unavailable.ani"));
                SetRoleCursor(OCR_SIZEALL,     Path.Combine(_cursorDir, "cat_move.ani"));
                SetRoleCursor(OCR_SIZENS,      Path.Combine(_cursorDir, "cat_ns.ani"));
                SetRoleCursor(OCR_SIZEWE,      Path.Combine(_cursorDir, "cat_ew.ani"));
                SetRoleCursor(OCR_SIZENWSE,    Path.Combine(_cursorDir, "cat_nwse.ani"));
                SetRoleCursor(OCR_SIZENESW,    Path.Combine(_cursorDir, "cat_nesw.ani"));
                SetRoleCursor(OCR_UP,          Path.Combine(_cursorDir, "cat_alt.ani"));
            }

            private void OnTick(object sender, EventArgs e)
            {
                long now = _clock.ElapsedMilliseconds;
                POINT pos;
                if (!GetCursorPos(out pos)) return;

                bool leftDown = (GetAsyncKeyState(VK_LBUTTON) & 0x8000) != 0;
                bool rightDown = (GetAsyncKeyState(VK_RBUTTON) & 0x8000) != 0;
                bool middleDown = (GetAsyncKeyState(VK_MBUTTON) & 0x8000) != 0;
                bool leftJustPressed = leftDown && !_prevLeftDown;
                bool rightJustPressed = rightDown && !_prevRightDown;
                bool middleJustPressed = middleDown && !_prevMiddleDown;
                _prevLeftDown = leftDown;
                _prevRightDown = rightDown;
                _prevMiddleDown = middleDown;

                int dx = pos.X - _lastPos.X;
                int dy = pos.Y - _lastPos.Y;
                bool moved = (Math.Abs(dx) + Math.Abs(dy)) >= 2;

                if (moved || leftDown || rightDown || middleDown)
                {
                    _lastMoveMs = now;
                    _forcedSleepUntilMs = 0;
                    _sleepEnterUntilMs = 0;
                }

                // Poll passive Synaptics SMBus touchpad packets (zero work when idle)
                PollSynaptics(moved);

                // Process new scroll events from Raw Input, WH_MOUSE_LL, or Synaptics
                int scrollSeq = Interlocked.CompareExchange(ref _scrollSeq, 0, 0);
                if (scrollSeq != _processedScrollSeq)
                {
                    _processedScrollSeq = scrollSeq;
                    int scrollDir = Interlocked.CompareExchange(ref _lastScrollDir, 0, 0);
                    _lastMoveMs = now;
                    _forcedSleepUntilMs = 0;
                    _sleepEnterUntilMs = 0;
                    if (_scrollToggle.Checked && now >= _dizzyUntilMs && !_dragging && scrollDir != 0)
                    {
                        _scrollUntilMs = now + SCROLL_HOLD_MS;
                        _activeScrollDir = scrollDir;
                        _turning = false;
                    }
                }

                if (moved)
                {
                    var sample = new Sample { X = pos.X, Y = pos.Y, T = now };
                    _spinSamples.Add(sample);
                    _speedSamples.Add(sample);
                    _lastPos = pos;
                }

                _spinSamples.PruneOlderThan(now - SPIN_WINDOW_MS);
                _speedSamples.PruneOlderThan(now - SPEED_WINDOW_MS);

                // 1. Detect circular spin -> 2-stage Dizzy Collapse onto Floor!
                if (_dizzyToggle.Checked && DetectCircularSpin())
                {
                    bool alreadyDizzy = now < _dizzyUntilMs;
                    if (!alreadyDizzy)
                    {
                        _dizzyFallUntilMs = now + DIZZY_FALL_MS;
                    }
                    _dizzyUntilMs = Math.Max(_dizzyUntilMs, now + DIZZY_TOTAL_MS);
                    _turning = false;
                    _clickUntilMs = 0;
                    _scrollUntilMs = 0;
                    _spinSamples.Clear();
                }

                // 2. Detect Left / Right / Middle clicks & LMB drag
                if (leftJustPressed)
                {
                    _lmbDownPos = pos;
                    _dragging = false;
                    if (_clickToggle.Checked && now >= _dizzyUntilMs)
                    {
                        _activeClick = ClickKind.Left;
                        _clickUntilMs = now + LEFT_CLICK_MS;
                        _turning = false;
                    }
                }
                if (rightJustPressed)
                {
                    if (_clickToggle.Checked && now >= _dizzyUntilMs && !_dragging)
                    {
                        _activeClick = ClickKind.Right;
                        _clickUntilMs = now + RIGHT_CLICK_MS;
                        _turning = false;
                    }
                }
                if (middleJustPressed)
                {
                    if (_clickToggle.Checked && now >= _dizzyUntilMs && !_dragging)
                    {
                        _activeClick = ClickKind.Middle;
                        _clickUntilMs = now + MIDDLE_CLICK_MS;
                        _turning = false;
                    }
                }

                if (leftDown)
                {
                    if (_dragToggle.Checked && !_dragging && now >= _dizzyUntilMs)
                    {
                        int ddx = pos.X - _lmbDownPos.X;
                        int ddy = pos.Y - _lmbDownPos.Y;
                        if ((ddx * ddx + ddy * ddy) >= (DRAG_THRESHOLD_PX * DRAG_THRESHOLD_PX))
                        {
                            _dragging = true;
                            _clickUntilMs = 0;
                            _scrollUntilMs = 0;
                            _turning = false;
                        }
                    }
                }
                else
                {
                    _dragging = false;
                }

                // 3. Measure smoothed speed & horizontal direction -> Fluid 3D Turn + Walk / Run!
                if ((_moveToggle.Checked || _dragging) && _speedSamples.Count >= 2)
                {
                    int count = _speedSamples.Count;
                    double pathPx = 0.0;
                    for (int i = 1; i < count; i++)
                    {
                        Sample prev = _speedSamples[i - 1];
                        Sample curr = _speedSamples[i];
                        double sx = curr.X - prev.X;
                        double sy = curr.Y - prev.Y;
                        pathPx += Math.Sqrt(sx * sx + sy * sy);
                    }
                    double speedPxPerSec = pathPx / (SPEED_WINDOW_MS / 1000.0);
                    int netDx = _speedSamples[count - 1].X - _speedSamples[0].X;

                    if ((now - _lastFlipMs) >= FLIP_DEBOUNCE_MS && now >= _dizzyUntilMs)
                    {
                        bool prevLeft = _facingLeft;
                        if (netDx <= -8)
                        {
                            _facingLeft = true;
                            _lastFlipMs = now;
                        }
                        else if (netDx >= 8)
                        {
                            _facingLeft = false;
                            _lastFlipMs = now;
                        }

                        if (_facingLeft != prevLeft)
                        {
                            // Trigger silky 5-frame 3D turn-around transition (skip while dragging or scrolling)
                            if (!_dragging && now >= _scrollUntilMs && _moveToggle.Checked)
                            {
                                _turnTarget = _facingLeft ? 4 : 0;
                                if (!_turning)
                                {
                                    _turnPos = prevLeft ? 4 : 0;
                                    _turning = true;
                                }
                            }
                            // Also keep Hand (Link Select) synced to the new direction when not overridden
                            if (!_handOverridden && _handFacingLeft != _facingLeft)
                            {
                                SetRoleCursor(OCR_HAND, _facingLeft ? _linkLPath : _linkRPath);
                                _handFacingLeft = _facingLeft;
                            }
                        }
                    }

                    if (_moveToggle.Checked)
                    {
                        if (speedPxPerSec >= RUN_SPEED_PX_S)
                        {
                            _runHoldUntilMs = now + RUN_HOLD_MS;
                            _walkHoldUntilMs = now + WALK_HOLD_MS + 60;
                        }
                        else if (speedPxPerSec >= WALK_SPEED_PX_S)
                        {
                            _walkHoldUntilMs = now + WALK_HOLD_MS;
                        }
                    }
                }

                // 4. Advance fluid 5-frame 3D turn transition if active (and not overridden by higher priority states)
                if (_turning && now >= _dizzyUntilMs && !_dragging && now >= _scrollUntilMs && now >= _clickUntilMs)
                {
                    if (_handOverridden)
                    {
                        SetRoleCursor(OCR_HAND, _facingLeft ? _linkLPath : _linkRPath);
                        _handFacingLeft = _facingLeft;
                        _handOverridden = false;
                    }
                    if (_ibeamOverridden)
                    {
                        SetRoleCursor(OCR_IBEAM, _textPath);
                        _ibeamOverridden = false;
                    }

                    if (_turnPos < _turnTarget) _turnPos++;
                    else if (_turnPos > _turnTarget) _turnPos--;

                    SetRoleCursor(OCR_NORMAL, _turnPaths[_turnPos]);
                    _state = CatState.Turning;
                    _statusItem.Text = _facingLeft ? "Pixel Cat 3D — Turning Left" : "Pixel Cat 3D — Turning Right";

                    if (_turnPos == _turnTarget)
                    {
                        _turning = false;
                    }
                    return;
                }

                // 5. Resolve bidirectional state priority:
                //    DizzyFall > DizzyFloor > Drag > ScrollDown/ScrollUp > MiddleClick/RightClick/LeftClick > Turning > Run > Walk > SleepEnter > Sleep > Normal
                CatState target = _facingLeft ? CatState.NormalLeft : CatState.NormalRight;
                if (now < _dizzyFallUntilMs)
                {
                    target = _facingLeft ? CatState.DizzyFallLeft : CatState.DizzyFallRight;
                }
                else if (now < _dizzyUntilMs)
                {
                    target = _facingLeft ? CatState.DizzyFloorLeft : CatState.DizzyFloorRight;
                }
                else if (_dragging)
                {
                    target = _facingLeft ? CatState.DragLeft : CatState.DragRight;
                }
                else if (now < _scrollUntilMs)
                {
                    if (_activeScrollDir > 0)
                        target = _facingLeft ? CatState.ScrollUpLeft : CatState.ScrollUpRight;
                    else
                        target = _facingLeft ? CatState.ScrollDownLeft : CatState.ScrollDownRight;
                }
                else if (now < _clickUntilMs)
                {
                    if (_activeClick == ClickKind.Middle)
                        target = _facingLeft ? CatState.MiddleClickLeft : CatState.MiddleClickRight;
                    else if (_activeClick == ClickKind.Right)
                        target = _facingLeft ? CatState.RightClickLeft : CatState.RightClickRight;
                    else
                        target = _facingLeft ? CatState.LeftClickLeft : CatState.LeftClickRight;
                }
                else if (_moveToggle.Checked && now < _runHoldUntilMs)
                {
                    target = _facingLeft ? CatState.RunLeft : CatState.RunRight;
                }
                else if (_moveToggle.Checked && now < _walkHoldUntilMs)
                {
                    target = _facingLeft ? CatState.WalkLeft : CatState.WalkRight;
                }
                else if (now < _forcedSleepUntilMs || (_idleToggle.Checked && (now - _lastMoveMs) >= IDLE_SLEEP_MS))
                {
                    bool isSleepingOrEntering = _state == CatState.SleepEnterLeft || _state == CatState.SleepEnterRight
                                             || _state == CatState.SleepLeft || _state == CatState.SleepRight;
                    bool hasEnter = _facingLeft ? _hasSleepEnterL : _hasSleepEnterR;
                    if (!isSleepingOrEntering)
                    {
                        if (hasEnter)
                        {
                            _sleepEnterUntilMs = now + SLEEP_ENTER_MS;
                            target = _facingLeft ? CatState.SleepEnterLeft : CatState.SleepEnterRight;
                        }
                        else
                        {
                            _sleepEnterUntilMs = 0;
                            target = _facingLeft ? CatState.SleepLeft : CatState.SleepRight;
                        }
                    }
                    else if (now < _sleepEnterUntilMs)
                    {
                        target = _facingLeft ? CatState.SleepEnterLeft : CatState.SleepEnterRight;
                    }
                    else
                    {
                        target = _facingLeft ? CatState.SleepLeft : CatState.SleepRight;
                    }
                }

                if (target != _state)
                {
                    TransitionTo(target);
                }
            }

            private bool DetectCircularSpin()
            {
                int count = _spinSamples.Count;
                if (count < SPIN_MIN_SAMPLES) return false;

                long duration = _spinSamples[count - 1].T - _spinSamples[0].T;
                if (duration < SPIN_MIN_DURATION_MS) return false;

                int minX = int.MaxValue, maxX = int.MinValue;
                int minY = int.MaxValue, maxY = int.MinValue;
                double totalPath = 0.0;
                double totalTurn = 0.0;

                double prevVx = 0, prevVy = 0;
                bool hasPrevV = false;

                for (int i = 0; i < count; i++)
                {
                    Sample cur = _spinSamples[i];
                    if (cur.X < minX) minX = cur.X;
                    if (cur.X > maxX) maxX = cur.X;
                    if (cur.Y < minY) minY = cur.Y;
                    if (cur.Y > maxY) maxY = cur.Y;

                    if (i == 0) continue;
                    Sample prv = _spinSamples[i - 1];
                    double vx = cur.X - prv.X;
                    double vy = cur.Y - prv.Y;
                    double len = Math.Sqrt(vx * vx + vy * vy);
                    if (len < 4.0) continue;
                    totalPath += len;

                    if (hasPrevV)
                    {
                        double cross = prevVx * vy - prevVy * vx;
                        double dot = prevVx * vx + prevVy * vy;
                        double angle = Math.Atan2(cross, dot);
                        if (Math.Abs(angle) < 2.35)
                        {
                            totalTurn += angle;
                        }
                    }

                    prevVx = vx;
                    prevVy = vy;
                    hasPrevV = true;
                }

                return totalPath >= SPIN_MIN_PATH_PX
                    && (maxX - minX) >= SPIN_MIN_BOX_PX
                    && (maxY - minY) >= SPIN_MIN_BOX_PX
                    && Math.Abs(totalTurn) >= SPIN_RADIANS_TRIGGER;
            }

            private void TransitionTo(CatState next)
            {
                string file = _normalLPath;
                string label = "Pixel Cat 3D — Sitting (Laser Left)";
                switch (next)
                {
                    case CatState.NormalRight:
                        file = _normalRPath;
                        label = "Pixel Cat 3D — Sitting (Laser Right)";
                        break;
                    case CatState.WalkRight:
                        file = _walkRPath;
                        label = "Pixel Cat 3D — Chasing Laser Right";
                        break;
                    case CatState.WalkLeft:
                        file = _walkLPath;
                        label = "Pixel Cat 3D — Chasing Laser Left";
                        break;
                    case CatState.RunRight:
                        file = _runRPath;
                        label = "Pixel Cat 3D — Sprinting Right!";
                        break;
                    case CatState.RunLeft:
                        file = _runLPath;
                        label = "Pixel Cat 3D — Sprinting Left!";
                        break;
                    case CatState.SleepEnterLeft:
                        file = _sleepEnterLPath;
                        label = "Pixel Cat 3D — Curling Up to Sleep";
                        break;
                    case CatState.SleepEnterRight:
                        file = _sleepEnterRPath;
                        label = "Pixel Cat 3D — Curling Up to Sleep";
                        break;
                    case CatState.SleepLeft:
                        file = _sleepLPath;
                        label = "Pixel Cat 3D — Sleeping (Zzz)";
                        break;
                    case CatState.SleepRight:
                        file = _sleepRPath;
                        label = "Pixel Cat 3D — Sleeping (Zzz)";
                        break;
                    case CatState.DizzyFallLeft:
                        file = _dizzyFallLPath;
                        label = "Pixel Cat 3D — Collapsing Dizzy!";
                        break;
                    case CatState.DizzyFallRight:
                        file = _dizzyFallRPath;
                        label = "Pixel Cat 3D — Collapsing Dizzy!";
                        break;
                    case CatState.DizzyFloorLeft:
                        file = _dizzyLPath;
                        label = "Pixel Cat 3D — Dizzy on Floor!";
                        break;
                    case CatState.DizzyFloorRight:
                        file = _dizzyRPath;
                        label = "Pixel Cat 3D — Dizzy on Floor!";
                        break;
                    case CatState.LeftClickLeft:
                        file = _slapLPath;
                        label = "Pixel Cat 3D — Swatting Laser Left!";
                        break;
                    case CatState.LeftClickRight:
                        file = _slapRPath;
                        label = "Pixel Cat 3D — Swatting Laser Right!";
                        break;
                    case CatState.RightClickLeft:
                        file = _rclickLPath;
                        label = "Pixel Cat 3D — Right-Click Swipe Left!";
                        break;
                    case CatState.RightClickRight:
                        file = _rclickRPath;
                        label = "Pixel Cat 3D — Right-Click Swipe Right!";
                        break;
                    case CatState.MiddleClickLeft:
                        file = _mclickLPath;
                        label = "Pixel Cat 3D — Middle-Click Pounce Left!";
                        break;
                    case CatState.MiddleClickRight:
                        file = _mclickRPath;
                        label = "Pixel Cat 3D — Middle-Click Pounce Right!";
                        break;
                    case CatState.DragLeft:
                        file = _dragLPath;
                        label = "Pixel Cat 3D — Dragging Left";
                        break;
                    case CatState.DragRight:
                        file = _dragRPath;
                        label = "Pixel Cat 3D — Dragging Right";
                        break;
                    case CatState.ScrollDownLeft:
                        file = _scrollDownLPath;
                        label = "Pixel Cat 3D — Scrolling Down (Falling)";
                        break;
                    case CatState.ScrollDownRight:
                        file = _scrollDownRPath;
                        label = "Pixel Cat 3D — Scrolling Down (Falling)";
                        break;
                    case CatState.ScrollUpLeft:
                        file = _scrollUpLPath;
                        label = "Pixel Cat 3D — Scrolling Up (Rising)";
                        break;
                    case CatState.ScrollUpRight:
                        file = _scrollUpRPath;
                        label = "Pixel Cat 3D — Scrolling Up (Rising)";
                        break;
                }

                SetRoleCursor(OCR_NORMAL, file);

                bool isScroll = next == CatState.ScrollDownLeft || next == CatState.ScrollDownRight
                             || next == CatState.ScrollUpLeft || next == CatState.ScrollUpRight;
                bool isDragOrClick = next == CatState.DragLeft || next == CatState.DragRight
                                  || next == CatState.LeftClickLeft || next == CatState.LeftClickRight
                                  || next == CatState.RightClickLeft || next == CatState.RightClickRight
                                  || next == CatState.MiddleClickLeft || next == CatState.MiddleClickRight;

                if (isScroll)
                {
                    SetRoleCursor(OCR_HAND, file);
                    SetRoleCursor(OCR_IBEAM, file);
                    _handOverridden = true;
                    _ibeamOverridden = true;
                }
                else if (isDragOrClick)
                {
                    SetRoleCursor(OCR_HAND, file);
                    _handOverridden = true;
                    if (_ibeamOverridden)
                    {
                        SetRoleCursor(OCR_IBEAM, _textPath);
                        _ibeamOverridden = false;
                    }
                }
                else
                {
                    if (_handOverridden)
                    {
                        SetRoleCursor(OCR_HAND, _facingLeft ? _linkLPath : _linkRPath);
                        _handFacingLeft = _facingLeft;
                        _handOverridden = false;
                    }
                    if (_ibeamOverridden)
                    {
                        SetRoleCursor(OCR_IBEAM, _textPath);
                        _ibeamOverridden = false;
                    }
                }

                _state = next;
                _statusItem.Text = label;
            }

            private void LogOverwrite(string msg)
            {
                try
                {
                    File.WriteAllText(
                        Path.Combine(_cursorDir, "watcher.log"),
                        DateTime.Now.ToString("HH:mm:ss.fff") + " " + msg + Environment.NewLine);
                }
                catch { }
            }

            private void ApplyCursorSize(int baseSize)
            {
                try
                {
                    using (var key = Registry.CurrentUser.OpenSubKey(CURSORS_REG_PATH, true))
                    {
                        if (key != null) key.SetValue("CursorBaseSize", baseSize, RegistryValueKind.DWord);
                    }
                    _targetCursorPx = ComputeTargetCursorPx();
                    SystemParametersInfo(SPI_SETCURSORSIZE, 0, (IntPtr)baseSize, SPIF_UPDATEINIFILE | SPIF_SENDCHANGE);
                    SystemParametersInfo(SPI_SETCURSORS, 0, IntPtr.Zero, SPIF_SENDCHANGE);
                    ApplyAllSystemRolesAtTargetSize();
                    _handOverridden = false;
                    _ibeamOverridden = false;
                    _turning = false;
                    _state = CatState.None;
                    TransitionTo(_facingLeft ? CatState.NormalLeft : CatState.NormalRight);
                    RefreshSizeChecks();
                }
                catch { }
            }

            private void RefreshSizeChecks()
            {
                _targetCursorPx = ComputeTargetCursorPx();
                int cur = 48;
                try
                {
                    using (var key = Registry.CurrentUser.OpenSubKey(CURSORS_REG_PATH, false))
                    {
                        if (key != null)
                        {
                            object v = key.GetValue("CursorBaseSize");
                            if (v is int) cur = (int)v;
                        }
                    }
                }
                catch { }
                _size32Item.Checked = (cur <= 36);
                _size48Item.Checked = (cur > 36 && cur <= 56);
                _size64Item.Checked = (cur > 56);
            }

            private void RestoreRegistryCursors()
            {
                SystemParametersInfo(SPI_SETCURSORS, 0, IntPtr.Zero, SPIF_SENDCHANGE);
            }

            private bool IsStartupEnabled()
            {
                try
                {
                    using (var key = Registry.CurrentUser.OpenSubKey(STARTUP_REG_PATH, false))
                    {
                        return key != null && key.GetValue(STARTUP_VALUE_NAME) != null;
                    }
                }
                catch { return false; }
            }

            private void SetStartupEnabled(bool enable)
            {
                try
                {
                    using (var key = Registry.CurrentUser.OpenSubKey(STARTUP_REG_PATH, true))
                    {
                        if (key == null) return;
                        if (enable)
                        {
                            string exe = Application.ExecutablePath;
                            key.SetValue(STARTUP_VALUE_NAME, "\"" + exe + "\" \"" + _cursorDir + "\"");
                        }
                        else
                        {
                            key.DeleteValue(STARTUP_VALUE_NAME, false);
                        }
                    }
                }
                catch { }
            }

            private void RestoreAndExit()
            {
                _timer.Stop();
                CleanupInputs();
                SetStartupEnabled(false);
                if (!string.IsNullOrEmpty(_restoreScriptPath) && File.Exists(_restoreScriptPath))
                {
                    try
                    {
                        Process.Start(new ProcessStartInfo("powershell.exe",
                            "-NoProfile -ExecutionPolicy Bypass -File \"" + _restoreScriptPath + "\"")
                        {
                            UseShellExecute = false,
                            CreateNoWindow = true
                        });
                    }
                    catch { RestoreRegistryCursors(); }
                }
                else
                {
                    RestoreRegistryCursors();
                }
                CleanupTray();
                ExitThread();
            }

            private void ExitCleanly()
            {
                _timer.Stop();
                CleanupInputs();
                RestoreRegistryCursors();
                CleanupTray();
                ExitThread();
            }

            private void CleanupTray()
            {
                CleanupInputs();
                _tray.Visible = false;
                _tray.Dispose();
                if (_trayIconHandle != IntPtr.Zero)
                {
                    DestroyIcon(_trayIconHandle);
                    _trayIconHandle = IntPtr.Zero;
                }
            }

            private static Icon BuildCatTrayIcon(out IntPtr handle)
            {
                string[] art = new[]
                {
                    "................",
                    "..KK........KK..",
                    ".KWWK......KWWK.",
                    ".KWWSK....KWWSK.",
                    ".KWWWWKKKKWWSSK.",
                    ".KWWWWWWWWWWSSK.",
                    ".KWWWWWWWWWWSSK.",
                    ".KWWWEWWWWEWSSK.",
                    ".KWWWEWWWWEWSSK.",
                    ".KWWWWWWWWWWSSK.",
                    ".KWWWWWWWWWWSSK.",
                    "..KWWWWWWWWSSK..",
                    "...KKKKKKKKKK...",
                    "................",
                    "................",
                    "................"
                };

                using (var bmp = new Bitmap(16, 16))
                {
                    for (int y = 0; y < 16; y++)
                    {
                        for (int x = 0; x < 16; x++)
                        {
                            char c = art[y][x];
                            Color col = Color.Transparent;
                            if (c == 'K') col = Color.FromArgb(255, 20, 22, 28);
                            else if (c == 'W') col = Color.FromArgb(255, 245, 248, 252);
                            else if (c == 'S') col = Color.FromArgb(255, 182, 195, 215);
                            else if (c == 'E') col = Color.FromArgb(255, 12, 13, 18);
                            bmp.SetPixel(x, y, col);
                        }
                    }
                    handle = bmp.GetHicon();
                    return Icon.FromHandle(handle);
                }
            }
        }

        [STAThread]
        private static void Main(string[] args)
        {
            bool createdNew;
            using (var mutex = new Mutex(true, @"Local\PixelCatCursorWatcher_v1", out createdNew))
            {
                if (!createdNew) return;

                string cursorDir = args.Length > 0 && Directory.Exists(args[0])
                    ? args[0]
                    : AppDomain.CurrentDomain.BaseDirectory;
                string previewHtml = args.Length > 1 ? args[1] : "";
                string restoreScript = args.Length > 2 ? args[2] : "";

                string pathsFile = Path.Combine(cursorDir, "paths.txt");
                if (File.Exists(pathsFile))
                {
                    try
                    {
                        string[] lines = File.ReadAllLines(pathsFile);
                        if (string.IsNullOrEmpty(previewHtml) && lines.Length > 0) previewHtml = lines[0].Trim();
                        if (string.IsNullOrEmpty(restoreScript) && lines.Length > 1) restoreScript = lines[1].Trim();
                    }
                    catch { }
                }

                SetProcessDPIAware();
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new WatcherContext(cursorDir, previewHtml, restoreScript));
            }
        }
    }
}
