// Read the Live dMix window without activating it. Only confirmed destinations go to stdout.
import AppKit
import Vision
import ScreenCaptureKit
import CoreImage

struct Landmark: Codable {
    let x, y, width, height: Int
    var samples: [Int] = []
}
struct Profile: Codable {
    let host: String
    let landmarks: [Landmark]
}
// Row positions and page lengths are shared by the reader and the navigation keys.
enum SendPage: String, CaseIterable {
    case aux, fx, mtx

    var rowCount: Int { self == .fx ? 7 : 12 }

    static func rowOffset(_ number: Int) -> CGFloat {
        (44.8 * CGFloat(number - 1)).rounded()
    }

    func adjacentRow(from key: String, step: Int) -> Int? {
        guard key.hasPrefix(rawValue), let number = Int(key.dropFirst(rawValue.count)),
              (1...rowCount).contains(number), (1...rowCount).contains(number + step) else { return nil }
        return number + step
    }
}
final class Frame {
    let width = 1920, height = 1055
    let pixels: CGContext
    let image: CGImage
    init?(_ image: CGImage) {
        guard image.width % 1920 == 0, image.height * 1920 == image.width * 1055,
              let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                bytesPerRow: width * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        self.image = image
        self.pixels = ctx
        ctx.draw(image, in: CGRect(x: 0,y: 0,width: width,height: height))
    }
    func color(_ x: Int, _ y: Int) -> Int {
        let p = pixels.data!.assumingMemoryBound(to: UInt8.self) + 4 * (y * width + x)
        return Int(p[0]) << 16 | Int(p[1]) << 8 | Int(p[2])
    }
    func samples(_ r: Landmark) -> [Int] {
        var result = [Int]()
        for y in stride(from:r.y,to:r.y+r.height,by:3) {
            for x in stride(from:r.x,to:r.x+r.width,by:3) { result.append(color(x,y)) }
        }
        return result
    }
    func near(_ x: Int, _ y: Int, _ rgb: Int, _ tolerance: Int = 15) -> Bool {
        return distance(color(x,y),rgb) <= tolerance
    }
    func candidate(_ profile: Profile) -> String {
        for landmark in profile.landmarks {
            let s = samples(landmark)
            let misses = zip(s,landmark.samples).filter {distance($0,$1)>26}.count
            if args.contains("--debug") { print("landmark",landmark.x,misses,s.count) }; if misses > s.count / 24 { return "hold" }
        }
        // Detail pages keep Main level control, including the per-channel send editors.
        if near(7,115,0x37220e) && near(25,113,0xf07b02) && near(36,120,0xfa8002) {
            return "detail"
        }
        if let send = highlightedRow() { return send }
        if near(148,112,0x5d2c2d) && near(198,112,0x5d2c2d) && near(1710,997,0x954071) {return "gain"}
        return near(99,118,0xf07b02) && near(1710,997,0x954071) ? "main" : "hold"
    }

    func highlightedRow() -> String? {
        let pages = [(SendPage.aux,226,109,0x523765,0x925db8,0x925db8),
                     (.fx,302,110,0x235276,0x326f9d,0x4793d9),
                     (.mtx,375,110,0x353960,0x4f5593,0x5960ae)]
        for (page,x,y,tab,row,footer) in pages where near(x,y,tab) && near(1710,997,footer) {
            let rows = (1...page.rowCount).filter { number in
                let top = 163 + Int(SendPage.rowOffset(number))
                return near(8,top,row) && near(12,top,row)
            }
            return rows.count == 1 ? page.rawValue + String(rows[0]) : "hold"
        }
        return nil
    }
    let channelTab = CGRect(x:1,y:155,width:60,height:37)
    let footer = CGRect(x:1695,y:1008,width:110,height:42)
    func auxRowLabel(_ row: Int) -> CGRect {
        CGRect(x:2,y:154 + SendPage.rowOffset(row),width:62,height:38)
    }
    func words(in region: CGRect) -> [String] {
        let factor = CGFloat(image.width)/1920
        guard let crop = image.cropping(to: region.applying(CGAffineTransform(scaleX:factor,y:factor))) else {return []}
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        do { try VNImageRequestHandler(cgImage:crop).perform([request]) } catch {return []}
        let words = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string.lowercased().filter {!$0.isWhitespace} }
        if args.contains("--debug") { print("OCR",words) }
        return words
    }
    func auxKey(at row: Int) -> String? {
        let names = words(in:auxRowLabel(row)).filter { word in
            guard word.hasPrefix("aux"), let number = Int(word.dropFirst(3)) else {return false}
            return (1...SendPage.aux.rowCount).contains(number) && word == "aux" + String(number)
        }
        return names.count == 1 ? names[0] : nil
    }
    func destination(for rowKey: String) -> String? {
        if rowKey == "hold" {return nil}
        if rowKey == "detail" {
            return words(in:channelTab).contains("chan") ? "main" : nil
        }
        var key = rowKey
        if rowKey.hasPrefix("aux"), let row = Int(rowKey.dropFirst(3)) {
            guard let label = auxKey(at:row) else {return nil}
            key = label
        }
        let region = key == "gain" ? CGRect(x:140,y:102,width:68,height:33) : footer
        let labels = words(in:region)
        return labels.contains(key) || (key == "main" && labels.contains("mainlr")) ? key : nil
    }
    // Linking a bus can change the labels without moving the highlighted row.
    func labelSamples(for rowKey: String) -> [Int] {
        let regions: [CGRect]
        if rowKey == "detail" { regions = [channelTab] }
        else if rowKey.hasPrefix("aux"), let row = Int(rowKey.dropFirst(3)) { regions = [auxRowLabel(row),footer] }
        else { return [] }
        return regions.flatMap {
            samples(Landmark(x:Int($0.minX),y:Int($0.minY),width:Int($0.width),height:Int($0.height)))
        }
    }
}
func distance(_ a: Int, _ b: Int) -> Int {
    return [0,8,16].map {abs(((a >> $0) & 255)-((b >> $0) & 255))}.max()!
}
func fileFrame(_ path: String) -> Frame? {
    guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath:path) as CFURL,nil),
          let image = CGImageSourceCreateImageAtIndex(src,0,nil) else {return nil}
    return Frame(image)
}
func liveFrame() -> Frame? {
    let apps = NSRunningApplication.runningApplications(withBundleIdentifier:"com.violetaudio.dmixstudio")
    let pids = Set(apps.map {Int($0.processIdentifier)})
    let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],0) as? [[String:Any]] ?? []
    let targets = windows.filter {pids.contains($0["kCGWindowOwnerPID"] as? Int ?? -1)
        && ($0["kCGWindowLayer"] as? Int)==0 && ($0["kCGWindowName"] as? String)?.contains("dMix Studio")==true}
    guard targets.count==1, let id = targets[0]["kCGWindowNumber"] as? UInt32,
          let image = CGWindowListCreateImage(.null,.optionIncludingWindow,id,[.boundsIgnoreFraming,.nominalResolution]) else {return nil}
    return Frame(image)
}
let args = Array(CommandLine.arguments.dropFirst())
if args.count==3 && args[0]=="--calibrate", let frame=(args[2]=="live" ? liveFrame() : fileFrame(args[2])) {
    // Device connection text, active Live tab, mixer instance selector, and online indicator.
    let boxes = [(425,56,135,25),(1131,9,90,29),(1704,103,45,30),(731,112,14,15)]
    let marks = boxes.map { x,y,w,h -> Landmark in
        var m = Landmark(x:x,y:y,width:w,height:h)
        m.samples=frame.samples(m)
        return m
    }
    FileHandle.standardOutput.write(try JSONEncoder().encode(Profile(host:args[1],landmarks:marks)))
    exit(0)
}
guard args.count>=2 else {exit(2)}
let profile = try JSONDecoder().decode(Profile.self,from:Data(contentsOf:URL(fileURLWithPath:args[1])))
guard args[0]==profile.host else {exit(2)}
if args.count>=3 {
    guard let frame=(args[2]=="live" ? liveFrame() : fileFrame(args[2])) else {exit(2)}
    let key=frame.candidate(profile)
    let view = frame.destination(for:key)
    print(view ?? "hold",view != nil);exit(0)
}
setbuf(stdout,nil)
final class WindowStream: NSObject, SCStreamOutput, SCStreamDelegate {
    let queue = DispatchQueue(label:"dMix Studio view")
    let context = CIContext(options:[.cacheIntermediates:false])
    var stream: SCStream?
    var windowID: CGWindowID = 0
    var candidate = "", confirmed = "hold"
    var labelSamples = [Int]()
    var lastCheck = Date.distantPast
    func hold() {
        if confirmed != "hold" {print("hold")}
        confirmed="hold"; candidate=""
    }
    func stream(_ stream: SCStream, didStopWithError error: Error) {
        print("hold"); exit(1)
    }
    func stream(_ stream: SCStream, didOutputSampleBuffer buffer: CMSampleBuffer, of type: SCStreamOutputType) {
        guard let attachments = CMSampleBufferGetSampleAttachmentsArray(buffer,createIfNecessary:false) as? [[SCStreamFrameInfo:Any]],
              let raw = attachments.first?[.status] as? Int, let status = SCFrameStatus(rawValue:raw) else {hold();return}
        if status == .idle {return}
        guard status == .complete, let pixel=buffer.imageBuffer else {hold();return}
        let ci=CIImage(cvPixelBuffer:pixel)
        guard let image=context.createCGImage(ci,from:ci.extent), let frame=Frame(image) else {hold();return}
        if let path=ProcessInfo.processInfo.environment["DMIX_VIEW_SAMPLE"] {
            let rep=NSBitmapImageRep(cgImage:image)
            try? rep.representation(using:.png,properties:[:])?.write(to:URL(fileURLWithPath:path))
            exit(0)
        }
        let key=frame.candidate(profile)
        let samples = frame.labelSamples(for:key)
        if key != candidate || samples != labelSamples {
            labelSamples = samples
            // Home and channel editing use the same assignments. Keep a confirmed
            // Main gesture armed across a directly observed transition between them.
            if confirmed == "main", (key == "detail" || key == "main"), frame.destination(for:key) == "main" {
                candidate=key
                return
            }
            hold();candidate=key;lastCheck=Date.distantPast
        }
        if key != "hold" && confirmed=="hold" && Date().timeIntervalSince(lastCheck)>0.1 {
            lastCheck=Date()
            if let key = frame.destination(for:key) {
                confirmed=key;print(key)
                if pendingAuxOne && key.hasPrefix("aux") {
                    pendingAuxOne=false
                    if Date()<pendingDeadline && key != "aux1" { _=click(30,173) }
                }
            }
        }
    }
    var pendingAuxOne = false
    var pendingDeadline = Date.distantPast
    func click(_ x: CGFloat, _ y: CGFloat) -> Bool {
        guard let info=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],0) as? [[String:Any]],
              let target=info.first(where: { $0["kCGWindowNumber"] as? UInt32==windowID }),
              let bounds=target["kCGWindowBounds"] as? [String:Any],
              let frame=CGRect(dictionaryRepresentation:bounds as CFDictionary),
              frame.width==1920 && frame.height==1055 else {return false}
        let p=CGPoint(x:frame.minX+x,y:frame.minY+y)
        let hit=info.first { entry in
            guard (entry["kCGWindowAlpha"] as? Double ?? 0)>0,
                  let dict=entry["kCGWindowBounds"] as? [String:Any],
                  let rect=CGRect(dictionaryRepresentation:dict as CFDictionary) else {return false}
            return rect.contains(p)
        }
        guard hit?["kCGWindowNumber"] as? UInt32==windowID else {return false}
        for type in [CGEventType.leftMouseDown,.leftMouseUp] {
            CGEvent(mouseEventSource:nil,mouseType:type,mouseCursorPosition:p,mouseButton:.left)?.post(tap:.cghidEventTap)
        }
        return true
    }
    func key(_ command:String) {
        guard confirmed != "hold" else {return}
        if command=="main" {pendingAuxOne=false; if confirmed != "main" { _=click(100,118) };return}
        if command=="aux1" {
            if confirmed.hasPrefix("aux") { if confirmed != "aux1" { _=click(30,173) } }
            else {pendingDeadline=Date().addingTimeInterval(1);pendingAuxOne=click(246,118)}
        } else if command == "prev" || command == "next" {
            let step = command == "next" ? 1 : -1
            // Read the visible row again because Studio may have changed since the MIDI press.
            guard let page = SendPage.allCases.first(where: { confirmed.hasPrefix($0.rawValue) }),
                  let frame = liveFrame(), let currentRow = frame.highlightedRow(),
                  frame.destination(for:currentRow) == confirmed,
                  let row = page.adjacentRow(from:currentRow, step:step) else {return}
            if page == .aux {
                guard let target = frame.auxKey(at:row), let next = Int(target.dropFirst(3)),
                      let current = Int(confirmed.dropFirst(3)), (next-current)*step > 0 else {return}
            }
            _ = click(30, 173 + SendPage.rowOffset(row))
        }
    }
    func start() async throws {
        let content=try await SCShareableContent.excludingDesktopWindows(true,onScreenWindowsOnly:true)
        let windows=content.windows.filter {$0.owningApplication?.bundleIdentifier=="com.violetaudio.dmixstudio"
            && $0.windowLayer==0 && $0.title?.contains("dMix Studio")==true}
        guard windows.count==1 else {exit(1)}
        let window=windows[0]
        guard Int(window.frame.width)==1920 && Int(window.frame.height)==1055 else {exit(1)}
        windowID=window.windowID
        let config=SCStreamConfiguration()
        config.width=1920;config.height=1055;config.showsCursor=false
        config.minimumFrameInterval=CMTime(value:1,timescale:15)
        config.queueDepth=3
        if #available(macOS 14.0,*) { config.ignoreShadowsSingleWindow=true }
        config.pixelFormat=kCVPixelFormatType_32BGRA
        config.colorSpaceName=CGColorSpace.sRGB
        let source=SCStream(filter:SCContentFilter(desktopIndependentWindow:window),configuration:config,delegate:self)
        self.stream=source
        try source.addStreamOutput(self,type:.screen,sampleHandlerQueue:queue)
        try await source.startCapture()
        let timer=DispatchSource.makeTimerSource(queue:queue)
        timer.schedule(deadline:.now(),repeating:.milliseconds(240))
        timer.setEventHandler { [self] in
            let info=CGWindowListCopyWindowInfo(.optionIncludingWindow,windowID) as? [[String:Any]]
            guard let current=info?.first, current["kCGWindowIsOnscreen"] as? Bool==true,
                let bounds=current["kCGWindowBounds"] as? [String:Any],
                bounds["Width"] as? Int==1920, bounds["Height"] as? Int==1055 else {
                print("hold");exit(1)
            }
            print(confirmed)
        }
        timer.resume()
        self.timer=timer
    }
    var timer:DispatchSourceTimer?
}
let observer=WindowStream()
DispatchQueue.global().async {
    while let line=readLine() { observer.queue.async { observer.key(line) } }
}
Task {
    do {try await observer.start()} catch {fputs("Studio capture: \(error)\n",stderr);exit(1)}
}
dispatchMain()
