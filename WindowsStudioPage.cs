using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Foundation;
using Windows.Storage.Streams;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Automation;
using System.Text.RegularExpressions;

// Read-only diagnostic for the measured 1920 x 1037 Dell Studio client layout.
class WindowsStudioPage {
    static T Finish<T>(IAsyncOperation<T> op) {
        var timer=System.Diagnostics.Stopwatch.StartNew();
        while(op.Status==AsyncStatus.Started) {
            if(timer.ElapsedMilliseconds>5000) throw new TimeoutException();
            System.Threading.Thread.Sleep(2);
        }
        try {return op.GetResults();} finally {op.Close();}
    }
    readonly OcrEngine engine=OcrEngine.TryCreateFromUserProfileLanguages();
    string Read(Bitmap img,Rectangle crop, int scale, int thresh) {
        using(var small=img.Clone(crop,PixelFormat.Format24bppRgb))
        using(var large=new Bitmap(scale*crop.Width+36,scale*crop.Height+36))
        using(var g=Graphics.FromImage(large))
        using(var stream=new MemoryStream()) {
            for(int y=0;y<small.Height;y++) for(int x=0;x<small.Width;x++) {
                var c=small.GetPixel(x,y);
                int gray=(c.R*30+c.G*59+c.B*11)/100;
                int v=thresh>0 ? (gray>=thresh?0:255) : Math.Max(0,Math.Min(255,(190-gray)*2));
                small.SetPixel(x,y,Color.FromArgb(v,v,v));
            }
            g.Clear(Color.White);
            g.DrawImage(small,18,18,scale*crop.Width,scale*crop.Height);
            large.Save(stream,ImageFormat.Png);stream.Position=0;
            using(var random=new InMemoryRandomAccessStream()) {
                using(var writer=new DataWriter(random)) { writer.WriteBytes(stream.ToArray()); Finish(writer.StoreAsync()); writer.DetachStream(); }
                random.Seek(0);
                var decoder=Finish(BitmapDecoder.CreateAsync(random));
                using(var bmp=Finish(decoder.GetSoftwareBitmapAsync())) {
                    return Finish(engine.RecognizeAsync(bmp)).Text;
                }
            }
        }
    }
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int left,top,right,bottom; }
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd,out Rect rect);
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hwnd,IntPtr dc,uint flags);

    static bool LiveTab(IntPtr hwnd) {
        var window=AutomationElement.FromHandle(hwnd);
        var tab=window.FindFirst(TreeScope.Descendants,new AndCondition(
            new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.TabItem),
            new PropertyCondition(AutomationElement.NameProperty,"Live dMix")));
        object selection;
        return tab!=null && tab.TryGetCurrentPattern(SelectionItemPattern.Pattern,out selection) &&
            ((SelectionItemPattern)selection).Current.IsSelected;
    }
    static bool Near(Bitmap frame, int x, int y, int rgb) {
        Color c=frame.GetPixel(x,y);
        return Math.Abs(c.R-(rgb>>16))<=10 && Math.Abs(c.G-((rgb>>8)&255))<=10 && Math.Abs(c.B-(rgb&255))<=10;
    }
    string Label(Bitmap frame, Rectangle bounds, int scale, int threshold) {
        return Regex.Replace(Read(frame,bounds,scale,threshold).ToUpperInvariant(),@"\s+","");
    }
    // An FX row is named for its effect. Only the footer contains the FX bus number.
    string NumberedFooter(Bitmap frame, Rectangle bounds, string family) {
        string pattern="^"+family+@"([1-9]|1[0-2])$";
        foreach(int threshold in new[]{0,120}) {
            string text=Label(frame,bounds,2,threshold);
            if(Regex.IsMatch(text,pattern)) return text;
            // OCR renders the numeral in FX 1 as I. The selected row must independently match.
            if(family=="FX" && text=="FXI") return "FX1";
        }
        return "";
    }
    string Identify(Bitmap frame, bool replay) {
        if(frame.Width!=1920 || frame.Height!=(replay ? 830 : 1037)) return "hold";
        if(liveHost!=null && !StandardMixerA(frame)) return "hold";
        // Channel Detail edits one strip on screen. The surface keeps its Main bank.
        if(Near(frame,7,115,0x37220e) && Near(frame,26,113,0xff7b00) && Near(frame,35,120,0xff7b00))
            return Label(frame,new Rectangle(1,155,60,37),4,0)=="CHAN" ? "main" : "hold";
        // Archived pages relocate only the lower-right panel into the top of the contact sheet.
        int dx=replay?0:938, dy=replay?0:622;
        int footerX=796+dx, footerY=362+dy;
        var footerBounds=new Rectangle(766+dx,379+dy,86,23);
        if(Near(frame,footerX,footerY,0x954071)) {
            if(Label(frame,footerBounds,2,0)!="MAINLR") return "hold";
            if(Near(frame,148,112,0x5d2b2d) && Near(frame,198,112,0x5d2b2d))
                return Label(frame,new Rectangle(140,103,68,33),2,0)=="GAIN"?"gain":"hold";
            return Near(frame,100,118,0xff7b00)?"main":"hold";
        }
        string family;
        int rowColor,rows;
        if(Near(frame,222,106,0x523765) && Near(frame,footerX,footerY,0x925db8)) {
            family="AUX";rowColor=0x925db8;rows=12;
        } else if(Near(frame,302,110,0x175275) && Near(frame,footerX,footerY,0x1d93da)) {
            family="FX";rowColor=0x216f9e;rows=7;
        } else if(Near(frame,375,110,0x35385f) && Near(frame,footerX,footerY,0x5960ae)) {
            family="MTX";rowColor=0x4f5593;rows=12;
        } else return "hold";
        string footer=NumberedFooter(frame,footerBounds,family);
        if(footer=="") return "hold";
        int selectedTop=-1,selectedRow=0;
        for(int row=0;row<rows;row++) {
            int top=156+(int)Math.Round(44.8*row);
            if(!Near(frame,5,top+1,rowColor) || !Near(frame,8,top+1,rowColor)) continue;
            if(selectedTop!=-1) return "hold";
            selectedTop=top;selectedRow=row+1;
        }
        if(selectedTop==-1) return "hold";
        if(family=="FX") return footer=="FX"+selectedRow?footer.ToLowerInvariant():"hold";
        var rowLabel=new Rectangle(0,selectedTop,59,35);
        foreach(int scale in new[]{2,4}) {
            string text=Label(frame,rowLabel,scale,140);
            if(Regex.IsMatch(text,"^"+family+@"([1-9]|1[0-2])$"))
                return text==footer?text.ToLowerInvariant():"hold";
        }
        return "hold";
    }
    static readonly int[] mixerAGlyph={224,224,480,432,432,816,1016,2040,1560,1548};
    string liveHost;
    Process settings;
    int visibleView=-1;
    // The six recall tiles occupy two columns in the measured Dell layout.
    static int SelectedView(Bitmap frame) {
        int selected=-1;
        for(int i=0;i<6;i++) {
            int x=1816+56*(i%2),y=589+43*(i/2);
            Color a=frame.GetPixel(x,y),b=frame.GetPixel(x+22,y);
            if(a.ToArgb()!=b.ToArgb()) return -2;
            if(a.B>100 && a.B>a.R+30 && a.G>a.R+15) {
                if(selected>=0) return -2;
                selected=i;
            } else if(!Near(frame,x,y,0x2d2d2d)) return -2;
        }
        return selected;
    }
    // The measured header shows the connected desk in green, the selected mixer,
    // and a View Group label when a custom channel order is active.
    bool StandardMixerA(Bitmap frame) {
        bool badge=false;
        for(int y=122;y<138;y++) for(int x=1305;x<1390;x++) {
            Color c=frame.GetPixel(x,y);
            if(Math.Max(c.R,Math.Max(c.G,c.B))>50) badge=true;
        }
        visibleView=settings==null?-1:SelectedView(frame);
        if(visibleView < -1 || badge!=(visibleView>=0)) return false;
        // Windows OCR drops the single-letter selector. Match its blue A glyph
        // including the background pixels so other mixer letters fail closed.
        for(int row=0;row<mixerAGlyph.Length;row++) {
            int bits=0;
            for(int col=0;col<12;col++) {
                Color c=frame.GetPixel(1715+col,114+row);
                if(c.B>120) bits |= 1<<col;
            }
            if(bits!=mixerAGlyph[row]) return false;
        }
        var connection=new Rectangle(422,51,360,42);
        int greenPixels=0;
        for(int y=59;y<82;y+=2) for(int x=422;x<782;x+=2) {
            Color c=frame.GetPixel(x,y);
            if(c.G>110 && c.G>c.R+45 && c.G>c.B+15) greenPixels++;
        }
        if(greenPixels<15) return false;
        string title=Label(frame,connection,4,0);
        var address=Regex.Match(title,@"(?<![0-9.])([0-9]+(?:\.[0-9]+){3})$");
        return address.Success && address.Groups[1].Value==liveHost;
    }
    string CurrentPage(IntPtr hwnd, out string status) {
        Rect rect;
        status="Bring dMix Studio to the front.";
        if(hwnd==IntPtr.Zero || GetForegroundWindow()!=hwnd) return "hold";
        status="Could not read the Studio window size.";
        if(!GetClientRect(hwnd,out rect)) return "hold";
        if(rect.right!=1920 || rect.bottom!=1037) {
            status="Studio client size is "+rect.right+" x "+rect.bottom+"; expected 1920 x 1037.";
            return "hold";
        }
        status="Select the Live dMix tab.";
        if(!LiveTab(hwnd)) return "hold";
        status="Could not capture the Live dMix window.";
        using(var frame=new Bitmap(rect.right,rect.bottom)) {
            using(var graphics=Graphics.FromImage(frame)) {
                IntPtr dc=graphics.GetHdc();
                try {if(!PrintWindow(hwnd,dc,3)) return "hold";}
                finally {graphics.ReleaseHdc(dc);}
            }
            if(GetForegroundWindow()!=hwnd || !LiveTab(hwnd)) return "hold";
            string page=Identify(frame,false);
            if(settings!=null && page!="hold") {
                if(visibleView>=0) {
                    settings.StandardInput.WriteLine(visibleView);
                    string members=settings.StandardOutput.ReadLine();
                    if(String.IsNullOrEmpty(members) || members=="hold") page="hold";
                    else page+=" "+visibleView+" "+members;
                } else page+=" -1";
            }
            if(GetForegroundWindow()!=hwnd || !LiveTab(hwnd)) return "hold";
            status=page=="hold"?"The reader could not confirm the active mixer page.":"Following "+page+".";
            return page;
        }
    }
    [MTAThread] static int Main(string[] args) {
        SetProcessDPIAware();
        var reader=new WindowsStudioPage();
        if(reader.engine==null) {Console.Error.WriteLine("Windows OCR is unavailable.");return 2;}
        bool views=args.Length==2 && args[0]=="--view-groups";
        bool liveStream=views || (args.Length==2 && args[0]=="--live-stream");
        bool liveReplay=args.Length==3 && args[0]=="--live-replay";
        if(liveReplay || liveStream) reader.liveHost=args[liveReplay?2:1];
        if(liveReplay || (args.Length==2 && args[0]=="--replay")) {
            var files=Directory.GetFiles(args[1],"*.png");
            Array.Sort(files,StringComparer.Ordinal);
            foreach(string file in files) using(var frame=new Bitmap(file))
                Console.WriteLine(Path.GetFileName(file)+" "+reader.Identify(frame,frame.Height==830));
            return 0;
        }
        bool stream=liveStream || (args.Length==1 && args[0]=="--stream");
        bool auxCheck=args.Length==1 && args[0]=="--aux-send-check";
        bool surfaceCheck=auxCheck || (args.Length==1 && args[0]=="--surface-check");
        if(args.Length!=0 && !surfaceCheck && !stream) return 2;
        var applications=Array.FindAll(Process.GetProcessesByName("dMix Studio"),
            app=>app.SessionId==Process.GetCurrentProcess().SessionId && app.MainWindowHandle!=IntPtr.Zero);
        if(applications.Length!=1) {
            if(stream) Console.WriteLine("hold");
            else Console.WriteLine("Open this check on the same desktop as one dMix Studio window.");
            return 2;
        }
        if(views) {
            var info=new ProcessStartInfo(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"studio-view-settings.exe"),
                "--follow "+applications[0].Id+" "+reader.liveHost);
            info.UseShellExecute=false;info.RedirectStandardInput=true;info.RedirectStandardOutput=true;info.CreateNoWindow=true;
            reader.settings=Process.Start(info);
        }
        string prefix=surfaceCheck ? "Surface follow " : "Page recognition ";
        string fileName=prefix+DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff")+".txt";
        if(!stream) Console.WriteLine(auxCheck?"Return to Live dMix and choose Aux 4. The test window lasts three minutes.":
            "Return to Live dMix and select the pages for this test. This read-only check closes in one minute.");
        using(var app=applications[0])
        using(var report=stream?null:File.CreateText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,fileName))) {
            if(report!=null) report.AutoFlush=true;
            var timer=Stopwatch.StartNew();
            string last=null,lastStatus=null;
            while((stream || timer.Elapsed.TotalSeconds<(auxCheck?180:60)) && !app.HasExited) {
                string page="hold";
                string status="Studio window unavailable.";
                try { page=reader.CurrentPage(app.MainWindowHandle,out status); }
                catch(ElementNotAvailableException) {}
                catch(TimeoutException) {}
                if(auxCheck && lastStatus!=status) {Console.WriteLine(status);lastStatus=status;}
                if(report!=null && (surfaceCheck || page!=last)) report.WriteLine(DateTime.UtcNow.ToString("o")+" "+page);
                if(stream || page!=last) Console.WriteLine(page);
                last=page;
                Thread.Sleep(200);
            }
            if(surfaceCheck) report.WriteLine(DateTime.UtcNow.ToString("o")+" hold");
        }
        if(reader.settings!=null){reader.settings.StandardInput.Close();reader.settings.Dispose();}
        return 0;
    }
}
