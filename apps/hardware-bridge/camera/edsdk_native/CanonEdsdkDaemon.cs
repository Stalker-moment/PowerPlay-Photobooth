using System;
using System.Collections.Concurrent;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace CamCanonEdsdkDaemon
{
    internal static class Native
    {
        public const uint EDS_ERR_OK = 0x00000000;
        public const uint EDS_ERR_OBJECT_NOTREADY = 0x0000A102;
        public const uint EDS_ERR_DEVICE_BUSY = 0x00000081;
        public const uint EDS_ERR_TAKE_PICTURE_AF_NG = 0x00008D01;

        public const uint kEdsPropID_SaveTo = 0x0000000b;
        public const uint kEdsPropID_Evf_OutputDevice = 0x00000500;
        public const uint kEdsPropID_Evf_Mode = 0x00000501;

        public const uint kEdsSaveTo_Host = 2;
        public const uint kEdsEvfOutputDevice_TFT = 1;
        public const uint kEdsEvfOutputDevice_PC = 2;

        public const uint kEdsCameraCommand_TakePicture = 0x00000000;
        public const uint kEdsCameraCommand_ExtendShutDownTimer = 0x00000001;
        public const uint kEdsCameraCommand_PressShutterButton = 0x00000004;

        public const int kEdsCameraCommand_ShutterButton_OFF = 0x00000000;
        public const int kEdsCameraCommand_ShutterButton_Completely = 0x00000003;
        public const int kEdsCameraCommand_ShutterButton_Completely_NonAF = 0x00010003;

        public const uint kEdsObjectEvent_All = 0x00000200;
        public const uint kEdsObjectEvent_DirItemRequestTransfer = 0x00000208;

        public const uint kEdsStateEvent_All = 0x00000300;
        public const uint kEdsStateEvent_Shutdown = 0x00000301;

        public const int EdsFileCreateDisposition_CreateAlways = 1;
        public const int EdsAccess_ReadWrite = 2;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
        public struct EdsDeviceInfo
        {
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)]
            public string szPortName;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)]
            public string szDeviceDescription;
            public uint DeviceSubType;
            public uint reserved;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct EdsCapacity
        {
            public int NumberOfFreeClusters;
            public int BytesPerSector;
            public int Reset;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
        public struct EdsDirectoryItemInfo
        {
            public ulong Size;
            public int isFolder;
            public uint GroupID;
            public uint Option;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)]
            public string szFileName;
            public uint format;
            public uint dateTime;
        }

        [UnmanagedFunctionPointer(CallingConvention.StdCall)]
        public delegate uint EdsObjectEventHandler(uint inEvent, IntPtr inRef, IntPtr inContext);

        [UnmanagedFunctionPointer(CallingConvention.StdCall)]
        public delegate uint EdsStateEventHandler(uint inEvent, uint inParameter, IntPtr inContext);

        [DllImport("EDSDK.dll")] public static extern uint EdsInitializeSDK();
        [DllImport("EDSDK.dll")] public static extern uint EdsTerminateSDK();
        [DllImport("EDSDK.dll")] public static extern uint EdsGetEvent();
        [DllImport("EDSDK.dll")] public static extern uint EdsRelease(IntPtr inRef);
        [DllImport("EDSDK.dll")] public static extern uint EdsGetCameraList(out IntPtr outCameraListRef);
        [DllImport("EDSDK.dll")] public static extern uint EdsGetChildCount(IntPtr inRef, out int outCount);
        [DllImport("EDSDK.dll")] public static extern uint EdsGetChildAtIndex(IntPtr inRef, int inIndex, out IntPtr outRef);
        [DllImport("EDSDK.dll")] public static extern uint EdsGetDeviceInfo(IntPtr inCameraRef, out EdsDeviceInfo outDeviceInfo);
        [DllImport("EDSDK.dll")] public static extern uint EdsOpenSession(IntPtr inCameraRef);
        [DllImport("EDSDK.dll")] public static extern uint EdsCloseSession(IntPtr inCameraRef);
        [DllImport("EDSDK.dll")] public static extern uint EdsSetCapacity(IntPtr inCameraRef, EdsCapacity inCapacity);
        [DllImport("EDSDK.dll")] public static extern uint EdsSendCommand(IntPtr inCameraRef, uint inCommand, int inParam);
        [DllImport("EDSDK.dll")] public static extern uint EdsSetPropertyData(IntPtr inRef, uint inPropertyID, int inParam, int inPropertySize, ref uint inPropertyData);
        [DllImport("EDSDK.dll")] public static extern uint EdsGetPropertyData(IntPtr inRef, uint inPropertyID, int inParam, int inPropertySize, out uint outPropertyData);
        [DllImport("EDSDK.dll")] public static extern uint EdsSetObjectEventHandler(IntPtr inCameraRef, uint inEvent, EdsObjectEventHandler inHandler, IntPtr inContext);
        [DllImport("EDSDK.dll")] public static extern uint EdsSetCameraStateEventHandler(IntPtr inCameraRef, uint inEvent, EdsStateEventHandler inHandler, IntPtr inContext);
        [DllImport("EDSDK.dll")] public static extern uint EdsCreateMemoryStream(ulong inBufferSize, out IntPtr outStream);
        [DllImport("EDSDK.dll")] public static extern uint EdsCreateFileStream(string inFileName, int inCreateDisposition, int inDesiredAccess, out IntPtr outStream);
        [DllImport("EDSDK.dll")] public static extern uint EdsCreateEvfImageRef(IntPtr inStreamRef, out IntPtr outEvfImageRef);
        [DllImport("EDSDK.dll")] public static extern uint EdsDownloadEvfImage(IntPtr inCameraRef, IntPtr outEvfImageRef);
        [DllImport("EDSDK.dll")] public static extern uint EdsGetPointer(IntPtr inStreamRef, out IntPtr outPointer);
        [DllImport("EDSDK.dll")] public static extern uint EdsGetLength(IntPtr inStreamRef, out ulong outLength);
        [DllImport("EDSDK.dll")] public static extern uint EdsGetDirectoryItemInfo(IntPtr inDirItemRef, out EdsDirectoryItemInfo outDirItemInfo);
        [DllImport("EDSDK.dll")] public static extern uint EdsDownload(IntPtr inDirItemRef, ulong inReadSize, IntPtr outStream);
        [DllImport("EDSDK.dll")] public static extern uint EdsDownloadComplete(IntPtr inDirItemRef);
        [DllImport("EDSDK.dll")] public static extern uint EdsDownloadCancel(IntPtr inDirItemRef);

        [StructLayout(LayoutKind.Sequential)]
        public struct MSG
        {
            public IntPtr hwnd;
            public uint message;
            public IntPtr wParam;
            public IntPtr lParam;
            public uint time;
            public int ptX;
            public int ptY;
        }

        [DllImport("user32.dll")]
        public static extern bool PeekMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax, uint wRemoveMsg);
        [DllImport("user32.dll")]
        public static extern bool TranslateMessage(ref MSG lpMsg);
        [DllImport("user32.dll")]
        public static extern IntPtr DispatchMessage(ref MSG lpMsg);

        public static void PumpMessages()
        {
            MSG msg;
            int limit = 24;
            while (limit-- > 0 && PeekMessage(out msg, IntPtr.Zero, 0, 0, 1))
            {
                TranslateMessage(ref msg);
                DispatchMessage(ref msg);
            }
            try { EdsGetEvent(); } catch { }
        }
    }

    internal sealed class CaptureJob
    {
        public string OutputPath;
        public ManualResetEventSlim Done = new ManualResetEventSlim(false);
        public bool Success;
        public string Error;
        public long SizeBytes;
        public long ElapsedMs;
        public string SavedFileName;
    }

    internal static class Program
    {
        private static volatile bool _running = true;
        private static volatile bool _connected = false;
        private static volatile bool _evfActive = false;
        private static volatile bool _capturing = false;
        private static string _model = "Canon EOS DSLR";
        private static string _portName = "";
        private static string _lastError = "";
        private static double _fps = 0.0;

        private static readonly object _frameLock = new object();
        private static byte[] _latestFrame = null;
        private static long _frameSeq = 0;

        private static readonly ConcurrentQueue<CaptureJob> _captureQueue = new ConcurrentQueue<CaptureJob>();
        private static CaptureJob _activeCapture = null;
        private static volatile bool _cameraShutdownEvent = false;

        // Keep delegates rooted so GC never collects native callbacks
        private static Native.EdsObjectEventHandler _objectHandler;
        private static Native.EdsStateEventHandler _stateHandler;

        private static int _httpPort = 8766;
        private static int _parentPid = 0;

        [STAThread]
        public static int Main(string[] args)
        {
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--port" && i + 1 < args.Length)
                {
                    int.TryParse(args[i + 1], out _httpPort);
                }
                else if (args[i] == "--parent-pid" && i + 1 < args.Length)
                {
                    int.TryParse(args[i + 1], out _parentPid);
                }
            }

            if (_parentPid > 0)
            {
                var watchdog = new Thread(() =>
                {
                    while (_running)
                    {
                        try
                        {
                            var p = System.Diagnostics.Process.GetProcessById(_parentPid);
                            if (p.HasExited) { _running = false; break; }
                        }
                        catch
                        {
                            _running = false;
                            break;
                        }
                        Thread.Sleep(1500);
                    }
                }) { IsBackground = true, Name = "ParentWatchdog" };
                watchdog.Start();
            }

            Console.CancelKeyPress += (s, e) =>
            {
                e.Cancel = true;
                _running = false;
            };

            // Start HTTP/MJPEG server on background thread
            var httpThread = new Thread(RunHttpServer) { IsBackground = true, Name = "EdsdkHttpServer" };
            httpThread.Start();

            // Run Canon EDSDK on THIS main STA thread (required by Canon COM/OLE)
            RunCameraLoop();
            return 0;
        }

        private static uint OnObjectEvent(uint inEvent, IntPtr inRef, IntPtr inContext)
        {
            if (inEvent == Native.kEdsObjectEvent_DirItemRequestTransfer && inRef != IntPtr.Zero)
            {
                try
                {
                    Native.EdsDirectoryItemInfo info;
                    uint err = Native.EdsGetDirectoryItemInfo(inRef, out info);
                    if (err == Native.EDS_ERR_OK)
                    {
                        var job = _activeCapture;
                        string fname = info.szFileName ?? "capture.jpg";
                        bool isJpg = fname.EndsWith(".jpg", StringComparison.OrdinalIgnoreCase)
                                  || fname.EndsWith(".jpeg", StringComparison.OrdinalIgnoreCase);

                        if (job != null && !job.Done.IsSet && (isJpg || string.IsNullOrEmpty(fname)))
                        {
                            string targetPath = job.OutputPath;
                            string dir = Path.GetDirectoryName(targetPath);
                            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);

                            IntPtr stream = IntPtr.Zero;
                            try
                            {
                                err = Native.EdsCreateFileStream(
                                    targetPath,
                                    Native.EdsFileCreateDisposition_CreateAlways,
                                    Native.EdsAccess_ReadWrite,
                                    out stream
                                );
                                if (err == Native.EDS_ERR_OK && stream != IntPtr.Zero)
                                {
                                    err = Native.EdsDownload(inRef, info.Size, stream);
                                    if (err == Native.EDS_ERR_OK)
                                    {
                                        Native.EdsDownloadComplete(inRef);
                                        job.Success = true;
                                        job.SizeBytes = (long)info.Size;
                                        job.SavedFileName = fname;
                                    }
                                    else
                                    {
                                        Native.EdsDownloadCancel(inRef);
                                        job.Error = "EdsDownload failed: 0x" + err.ToString("X8");
                                    }
                                }
                                else
                                {
                                    Native.EdsDownloadCancel(inRef);
                                    job.Error = "EdsCreateFileStream failed: 0x" + err.ToString("X8");
                                }
                            }
                            finally
                            {
                                if (stream != IntPtr.Zero) Native.EdsRelease(stream);
                                job.Done.Set();
                            }
                        }
                        else
                        {
                            // Skip RAW (.CR2) or unsolicited transfer cleanly so camera buffer never stalls
                            Native.EdsDownloadCancel(inRef);
                        }
                    }
                    else
                    {
                        Native.EdsDownloadCancel(inRef);
                    }
                }
                catch (Exception ex)
                {
                    try { Native.EdsDownloadCancel(inRef); } catch { }
                    var job = _activeCapture;
                    if (job != null && !job.Done.IsSet)
                    {
                        job.Error = ex.Message;
                        job.Done.Set();
                    }
                }
                finally
                {
                    Native.EdsRelease(inRef);
                }
            }
            else if (inRef != IntPtr.Zero)
            {
                Native.EdsRelease(inRef);
            }
            return Native.EDS_ERR_OK;
        }

        private static uint OnStateEvent(uint inEvent, uint inParameter, IntPtr inContext)
        {
            if (inEvent == Native.kEdsStateEvent_Shutdown)
            {
                _cameraShutdownEvent = true;
            }
            return Native.EDS_ERR_OK;
        }

        private static bool EnableEvf(IntPtr camera)
        {
            uint evfMode = 1;
            Native.EdsSetPropertyData(camera, Native.kEdsPropID_Evf_Mode, 0, sizeof(uint), ref evfMode);

            uint device = 0;
            Native.EdsGetPropertyData(camera, Native.kEdsPropID_Evf_OutputDevice, 0, sizeof(uint), out device);
            // PC-only output keeps camera LCD off (cooler, longer battery, faster USB transfer)
            uint target = Native.kEdsEvfOutputDevice_PC;
            if ((device & Native.kEdsEvfOutputDevice_PC) == 0)
            {
                uint err = Native.EdsSetPropertyData(camera, Native.kEdsPropID_Evf_OutputDevice, 0, sizeof(uint), ref target);
                if (err != Native.EDS_ERR_OK)
                {
                    // Fallback: PC | TFT
                    target = Native.kEdsEvfOutputDevice_PC | Native.kEdsEvfOutputDevice_TFT;
                    err = Native.EdsSetPropertyData(camera, Native.kEdsPropID_Evf_OutputDevice, 0, sizeof(uint), ref target);
                    if (err != Native.EDS_ERR_OK) return false;
                }
            }
            return true;
        }

        private static void DisableEvf(IntPtr camera)
        {
            try
            {
                uint off = 0;
                Native.EdsSetPropertyData(camera, Native.kEdsPropID_Evf_OutputDevice, 0, sizeof(uint), ref off);
            }
            catch { }
        }

        private static bool DownloadOneEvfFrame(
            IntPtr camera,
            out byte[] jpegBytes,
            out uint lastErr)
        {
            jpegBytes = null;
            lastErr = Native.EDS_ERR_OK;
            IntPtr stream = IntPtr.Zero;
            IntPtr evfImage = IntPtr.Zero;
            try
            {
                // Fresh auto-sized memory stream per frame guarantees exact JPEG length
                // (reusing one stream caused EdsGetLength to stay at high-water mark 440KB+!).
                lastErr = Native.EdsCreateMemoryStream(0UL, out stream);
                if (lastErr != Native.EDS_ERR_OK || stream == IntPtr.Zero) return false;

                lastErr = Native.EdsCreateEvfImageRef(stream, out evfImage);
                if (lastErr != Native.EDS_ERR_OK || evfImage == IntPtr.Zero) return false;

                lastErr = Native.EdsDownloadEvfImage(camera, evfImage);
                if (lastErr != Native.EDS_ERR_OK) return false;

                IntPtr ptr;
                ulong len;
                if (Native.EdsGetPointer(stream, out ptr) != Native.EDS_ERR_OK ||
                    Native.EdsGetLength(stream, out len) != Native.EDS_ERR_OK ||
                    len < 512 || len > 4UL * 1024UL * 1024UL)
                {
                    return false;
                }

                byte[] buf = new byte[(int)len];
                Marshal.Copy(ptr, buf, 0, (int)len);
                if (buf[0] == 0xFF && buf[1] == 0xD8)
                {
                    jpegBytes = buf;
                    return true;
                }
                return false;
            }
            finally
            {
                if (evfImage != IntPtr.Zero) Native.EdsRelease(evfImage);
                if (stream != IntPtr.Zero) Native.EdsRelease(stream);
            }
        }

        private static void ExecuteCapture(IntPtr camera, CaptureJob job)
        {
            var sw = System.Diagnostics.Stopwatch.StartNew();
            _capturing = true;
            _activeCapture = job;

            try
            {
                // Fire INSTANT physical DSLR shutter WITHOUT Live View contrast-AF hunting!
                // On Canon EOS 700D, standard TakePicture hunts AF for 0.8-2.5s after countdown hits 0,
                // causing missed poses & mismatch with Live Photo. Completely_NonAF fires in <80ms!
                uint err = Native.EdsSendCommand(
                    camera,
                    Native.kEdsCameraCommand_PressShutterButton,
                    Native.kEdsCameraCommand_ShutterButton_Completely_NonAF
                );
                Thread.Sleep(45);
                Native.EdsSendCommand(
                    camera,
                    Native.kEdsCameraCommand_PressShutterButton,
                    Native.kEdsCameraCommand_ShutterButton_OFF
                );

                if (err != Native.EDS_ERR_OK)
                {
                    // Fallback to standard TakePicture only if camera rejected NonAF command
                    Thread.Sleep(30);
                    Native.PumpMessages();
                    err = Native.EdsSendCommand(camera, Native.kEdsCameraCommand_TakePicture, 0);
                }

                if (err != Native.EDS_ERR_OK)
                {
                    // Final fallback using standard Completely shutter press
                    err = Native.EdsSendCommand(
                        camera,
                        Native.kEdsCameraCommand_PressShutterButton,
                        Native.kEdsCameraCommand_ShutterButton_Completely
                    );
                    Thread.Sleep(100);
                    Native.EdsSendCommand(
                        camera,
                        Native.kEdsCameraCommand_PressShutterButton,
                        Native.kEdsCameraCommand_ShutterButton_OFF
                    );
                }

                if (err != Native.EDS_ERR_OK)
                {
                    job.Error = "Shutter command failed: 0x" + err.ToString("X8");
                    job.Done.Set();
                    return;
                }

                // Pump EDSDK/COM messages until DirItemRequestTransfer finishes downloading JPEG
                long deadlineMs = 9500;
                while (!job.Done.IsSet && sw.ElapsedMilliseconds < deadlineMs)
                {
                    Native.PumpMessages();
                    Thread.Sleep(8);
                }

                if (!job.Done.IsSet)
                {
                    job.Error = "Timeout menunggu transfer JPEG dari Canon EOS.";
                    job.Done.Set();
                }
            }
            catch (Exception ex)
            {
                if (!job.Done.IsSet)
                {
                    job.Error = ex.Message;
                    job.Done.Set();
                }
            }
            finally
            {
                job.ElapsedMs = sw.ElapsedMilliseconds;
                _activeCapture = null;
                _capturing = false;
                // Re-ensure EVF is active immediately after shutter click
                Native.PumpMessages();
                EnableEvf(camera);
            }
        }

        private static void RunCameraLoop()
        {
            uint initErr = Native.EdsInitializeSDK();
            if (initErr != Native.EDS_ERR_OK)
            {
                _lastError = "EdsInitializeSDK failed: 0x" + initErr.ToString("X8");
                Console.Error.WriteLine("[EDSDK] " + _lastError);
                return;
            }

            _objectHandler = new Native.EdsObjectEventHandler(OnObjectEvent);
            _stateHandler = new Native.EdsStateEventHandler(OnStateEvent);
            Console.WriteLine("[EDSDK] Native Canon EDSDK Daemon listening on http://127.0.0.1:" + _httpPort);

            try
            {
                while (_running)
                {
                    IntPtr cameraList = IntPtr.Zero;
                    IntPtr camera = IntPtr.Zero;
                    _connected = false;
                    _evfActive = false;
                    _fps = 0.0;
                    _cameraShutdownEvent = false;

                    try
                    {
                        uint err = Native.EdsGetCameraList(out cameraList);
                        int count = 0;
                        if (err == Native.EDS_ERR_OK && cameraList != IntPtr.Zero)
                        {
                            Native.EdsGetChildCount(cameraList, out count);
                        }

                        if (count <= 0)
                        {
                            _lastError = "Tidak ada kamera Canon EOS terdeteksi via USB.";
                            if (cameraList != IntPtr.Zero) Native.EdsRelease(cameraList);
                            Native.PumpMessages();
                            Thread.Sleep(900);
                            continue;
                        }

                        err = Native.EdsGetChildAtIndex(cameraList, 0, out camera);
                        Native.EdsRelease(cameraList);
                        cameraList = IntPtr.Zero;

                        if (err != Native.EDS_ERR_OK || camera == IntPtr.Zero)
                        {
                            _lastError = "EdsGetChildAtIndex failed: 0x" + err.ToString("X8");
                            Thread.Sleep(900);
                            continue;
                        }

                        Native.EdsDeviceInfo devInfo;
                        if (Native.EdsGetDeviceInfo(camera, out devInfo) == Native.EDS_ERR_OK)
                        {
                            _model = string.IsNullOrWhiteSpace(devInfo.szDeviceDescription)
                                ? "Canon EOS DSLR"
                                : devInfo.szDeviceDescription.Trim();
                            _portName = devInfo.szPortName ?? "";
                        }

                        err = Native.EdsOpenSession(camera);
                        if (err != Native.EDS_ERR_OK)
                        {
                            _lastError = "EdsOpenSession failed (tutup digiCamControl / EOS Utility jika masih aktif): 0x" + err.ToString("X8");
                            Native.EdsRelease(camera);
                            camera = IntPtr.Zero;
                            Thread.Sleep(1200);
                            continue;
                        }

                        // Register transfer & shutdown callbacks
                        Native.EdsSetObjectEventHandler(camera, Native.kEdsObjectEvent_All, _objectHandler, IntPtr.Zero);
                        Native.EdsSetCameraStateEventHandler(camera, Native.kEdsStateEvent_All, _stateHandler, IntPtr.Zero);

                        // Save directly to PC Host with large virtual free capacity
                        uint saveTo = Native.kEdsSaveTo_Host;
                        Native.EdsSetPropertyData(camera, Native.kEdsPropID_SaveTo, 0, sizeof(uint), ref saveTo);
                        var cap = new Native.EdsCapacity { NumberOfFreeClusters = 0x7FFFFFFF, BytesPerSector = 0x1000, Reset = 1 };
                        Native.EdsSetCapacity(camera, cap);

                        _evfActive = EnableEvf(camera);
                        _connected = true;
                        _lastError = "";
                        Console.WriteLine("[EDSDK] Connected: " + _model + " (" + _portName + ") | EVF=" + _evfActive);

                        var fpsSw = System.Diagnostics.Stopwatch.StartNew();
                        int fpsFrames = 0;
                        var keepAliveSw = System.Diagnostics.Stopwatch.StartNew();
                        int consecutiveErrors = 0;

                        while (_running && !_cameraShutdownEvent)
                        {
                            Native.PumpMessages();

                            // Priority: process capture job immediately
                            CaptureJob job;
                            if (_captureQueue.TryDequeue(out job))
                            {
                                ExecuteCapture(camera, job);
                                consecutiveErrors = 0;
                                continue;
                            }

                            // Keep camera awake every 45 seconds (Canon minimum auto-off is 60s)
                            if (keepAliveSw.ElapsedMilliseconds >= 45000)
                            {
                                Native.EdsSendCommand(camera, Native.kEdsCameraCommand_ExtendShutDownTimer, 0);
                                keepAliveSw.Restart();
                            }

                            // Download next Live View EVF frame at maximum native USB speed
                            byte[] frame;
                            uint evfErr;
                            if (DownloadOneEvfFrame(camera, out frame, out evfErr))
                            {
                                consecutiveErrors = 0;
                                _evfActive = true;
                                lock (_frameLock)
                                {
                                    _latestFrame = frame;
                                    _frameSeq++;
                                    Monitor.PulseAll(_frameLock);
                                }

                                fpsFrames++;
                                if (fpsSw.ElapsedMilliseconds >= 1000)
                                {
                                    _fps = Math.Round(fpsFrames * 1000.0 / fpsSw.ElapsedMilliseconds, 1);
                                    fpsFrames = 0;
                                    fpsSw.Restart();
                                }
                            }
                            else
                            {
                                if (evfErr == Native.EDS_ERR_OBJECT_NOTREADY || evfErr == Native.EDS_ERR_DEVICE_BUSY)
                                {
                                    Thread.Sleep(2);
                                }
                                else
                                {
                                    consecutiveErrors++;
                                    if (consecutiveErrors == 8)
                                    {
                                        EnableEvf(camera);
                                    }
                                    else if (consecutiveErrors >= 40)
                                    {
                                        _lastError = "Live View terputus (0x" + evfErr.ToString("X8") + "), menyambung ulang...";
                                        break;
                                    }
                                    Thread.Sleep(25);
                                }
                            }
                        }
                    }
                    catch (Exception ex)
                    {
                        _lastError = ex.Message;
                    }
                    finally
                    {
                        _connected = false;
                        _evfActive = false;
                        _fps = 0.0;
                        if (camera != IntPtr.Zero)
                        {
                            DisableEvf(camera);
                            try { Native.EdsCloseSession(camera); } catch { }
                            try { Native.EdsRelease(camera); } catch { }
                        }
                        if (cameraList != IntPtr.Zero)
                        {
                            try { Native.EdsRelease(cameraList); } catch { }
                        }
                    }

                    if (_running) Thread.Sleep(1000);
                }
            }
            finally
            {
                try { Native.EdsTerminateSDK(); } catch { }
            }
        }

        private static void RunHttpServer()
        {
            TcpListener listener = null;
            try
            {
                listener = new TcpListener(IPAddress.Loopback, _httpPort);
                listener.Start();
                while (_running)
                {
                    if (!listener.Pending())
                    {
                        Thread.Sleep(10);
                        continue;
                    }
                    var client = listener.AcceptTcpClient();
                    client.NoDelay = true;
                    ThreadPool.QueueUserWorkItem(_ => HandleClient(client));
                }
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[EDSDK HTTP] Error: " + ex.Message);
            }
            finally
            {
                try { if (listener != null) listener.Stop(); } catch { }
            }
        }

        private static string EscapeJson(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", " ");
        }

        private static string GetQueryParam(string pathAndQuery, string key)
        {
            int q = pathAndQuery.IndexOf('?');
            if (q < 0) return null;
            string qs = pathAndQuery.Substring(q + 1);
            foreach (var part in qs.Split('&'))
            {
                int eq = part.IndexOf('=');
                if (eq <= 0) continue;
                string k = Uri.UnescapeDataString(part.Substring(0, eq));
                if (string.Equals(k, key, StringComparison.OrdinalIgnoreCase))
                {
                    return Uri.UnescapeDataString(part.Substring(eq + 1).Replace('+', ' '));
                }
            }
            return null;
        }

        private static void SendJson(NetworkStream ns, int statusCode, string json)
        {
            byte[] body = Encoding.UTF8.GetBytes(json);
            string statusText = statusCode == 200 ? "OK" : (statusCode == 503 ? "Service Unavailable" : "Error");
            string headers =
                "HTTP/1.1 " + statusCode + " " + statusText + "\r\n" +
                "Content-Type: application/json; charset=utf-8\r\n" +
                "Cache-Control: no-store\r\n" +
                "Content-Length: " + body.Length + "\r\n" +
                "Connection: close\r\n\r\n";
            byte[] hb = Encoding.ASCII.GetBytes(headers);
            ns.Write(hb, 0, hb.Length);
            ns.Write(body, 0, body.Length);
            ns.Flush();
        }

        private static void HandleClient(TcpClient client)
        {
            using (client)
            {
                try
                {
                    client.ReceiveTimeout = 5000;
                    client.SendTimeout = 5000;
                    var ns = client.GetStream();
                    using (var reader = new StreamReader(ns, Encoding.ASCII, false, 1024, true))
                    {
                        string reqLine = reader.ReadLine();
                        if (string.IsNullOrEmpty(reqLine)) return;
                        // Drain remaining request headers
                        string line;
                        while (!string.IsNullOrEmpty(line = reader.ReadLine())) { }

                        string[] parts = reqLine.Split(' ');
                        if (parts.Length < 2) return;
                        string method = parts[0].ToUpperInvariant();
                        string rawPath = parts[1];
                        string pathOnly = rawPath.Contains("?") ? rawPath.Substring(0, rawPath.IndexOf('?')) : rawPath;

                        if (pathOnly == "/health")
                        {
                            long seq;
                            lock (_frameLock) seq = _frameSeq;
                            string json = string.Format(
                                System.Globalization.CultureInfo.InvariantCulture,
                                "{{\"connected\":{0},\"evf_active\":{1},\"capturing\":{2},\"model\":\"{3}\",\"port\":\"{4}\",\"fps\":{5:0.0},\"frame_seq\":{6},\"last_error\":\"{7}\"}}",
                                _connected ? "true" : "false",
                                _evfActive ? "true" : "false",
                                _capturing ? "true" : "false",
                                EscapeJson(_model),
                                EscapeJson(_portName),
                                _fps,
                                seq,
                                EscapeJson(_lastError)
                            );
                            SendJson(ns, 200, json);
                            return;
                        }

                        if (pathOnly == "/frame.jpg")
                        {
                            byte[] frame;
                            long seq;
                            lock (_frameLock)
                            {
                                frame = _latestFrame;
                                seq = _frameSeq;
                            }
                            if (frame == null)
                            {
                                byte[] empty = Encoding.ASCII.GetBytes("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
                                ns.Write(empty, 0, empty.Length);
                                return;
                            }
                            string hdr =
                                "HTTP/1.1 200 OK\r\n" +
                                "Content-Type: image/jpeg\r\n" +
                                "Cache-Control: no-store\r\n" +
                                "X-Frame-Seq: " + seq + "\r\n" +
                                "Content-Length: " + frame.Length + "\r\n" +
                                "Connection: close\r\n\r\n";
                            byte[] hb = Encoding.ASCII.GetBytes(hdr);
                            ns.Write(hb, 0, hb.Length);
                            ns.Write(frame, 0, frame.Length);
                            ns.Flush();
                            return;
                        }

                        if (pathOnly == "/stream.mjpeg")
                        {
                            string hdr =
                                "HTTP/1.1 200 OK\r\n" +
                                "Content-Type: multipart/x-mixed-replace; boundary=frame\r\n" +
                                "Cache-Control: no-store, no-cache\r\n" +
                                "Pragma: no-cache\r\n" +
                                "Connection: close\r\n\r\n";
                            byte[] hb = Encoding.ASCII.GetBytes(hdr);
                            ns.Write(hb, 0, hb.Length);
                            ns.Flush();

                            long lastSent = -1;
                            while (_running && client.Connected)
                            {
                                byte[] frame = null;
                                long seq = 0;
                                lock (_frameLock)
                                {
                                    if (_latestFrame == null || _frameSeq == lastSent)
                                    {
                                        Monitor.Wait(_frameLock, 80);
                                    }
                                    if (_latestFrame != null && _frameSeq != lastSent)
                                    {
                                        frame = _latestFrame;
                                        seq = _frameSeq;
                                    }
                                }

                                if (frame != null)
                                {
                                    lastSent = seq;
                                    string partHdr =
                                        "--frame\r\n" +
                                        "Content-Type: image/jpeg\r\n" +
                                        "Content-Length: " + frame.Length + "\r\n\r\n";
                                    byte[] phb = Encoding.ASCII.GetBytes(partHdr);
                                    byte[] crlf = Encoding.ASCII.GetBytes("\r\n");
                                    ns.Write(phb, 0, phb.Length);
                                    ns.Write(frame, 0, frame.Length);
                                    ns.Write(crlf, 0, crlf.Length);
                                    ns.Flush();
                                }
                            }
                            return;
                        }

                        if (pathOnly == "/capture" && (method == "POST" || method == "GET"))
                        {
                            if (!_connected)
                            {
                                SendJson(ns, 503, "{\"success\":false,\"error\":\"Kamera Canon EOS belum terhubung.\"}");
                                return;
                            }
                            string outPath = GetQueryParam(rawPath, "output");
                            if (string.IsNullOrWhiteSpace(outPath))
                            {
                                outPath = Path.Combine(Path.GetTempPath(), "canon_shot_" + DateTime.UtcNow.Ticks + ".jpg");
                            }
                            var capSw = System.Diagnostics.Stopwatch.StartNew();
                            var job = new CaptureJob { OutputPath = outPath };
                            _captureQueue.Enqueue(job);
                            job.Done.Wait(11000);
                            capSw.Stop();
                            long elapsed = job.ElapsedMs > 0 ? job.ElapsedMs : capSw.ElapsedMilliseconds;

                            string json = string.Format(
                                System.Globalization.CultureInfo.InvariantCulture,
                                "{{\"success\":{0},\"path\":\"{1}\",\"size_bytes\":{2},\"elapsed_ms\":{3},\"file_name\":\"{4}\",\"error\":\"{5}\"}}",
                                job.Success ? "true" : "false",
                                EscapeJson(job.OutputPath),
                                job.SizeBytes,
                                elapsed,
                                EscapeJson(job.SavedFileName),
                                EscapeJson(job.Error)
                            );
                            SendJson(ns, job.Success ? 200 : 500, json);
                            return;
                        }

                        if (pathOnly == "/shutdown" && (method == "POST" || method == "GET"))
                        {
                            SendJson(ns, 200, "{\"ok\":true}");
                            _running = false;
                            return;
                        }

                        SendJson(ns, 404, "{\"error\":\"not_found\"}");
                    }
                }
                catch
                {
                    // Client disconnected cleanly
                }
            }
        }
    }
}
