#import <Cocoa/Cocoa.h>
#import <CoreMIDI/CoreMIDI.h>
#import <mach/mach_time.h>

static NSString *displayName(MIDIEndpointRef endpoint) {
    CFStringRef name = NULL;
    MIDIObjectGetStringProperty(endpoint, kMIDIPropertyDisplayName, &name);
    return CFBridgingRelease(name) ?: @"(unnamed)";
}

static NSString *hex(NSData *data) {
    NSMutableArray *out = [NSMutableArray array];
    const UInt8 *bytes = data.bytes;
    for (NSUInteger i = 0; i < data.length; i++) [out addObject:[NSString stringWithFormat:@"%02X", bytes[i]]];
    return [out componentsJoinedByString:@" "];
}

// Interpret only complete channel messages. Every original packet is also recorded.
static NSString *decode(NSData *data) {
    const UInt8 *b = data.bytes;
    if (!data.length) return @"";
    if (b[0] == 0xf0) return @"SysEx";
    NSMutableArray *labels = [NSMutableArray array];
    for (NSUInteger i = 0; i < data.length;) {
        UInt8 status = b[i++];
        if (status < 0x80 || status >= 0xf0) break;
        UInt8 type = status >> 4;
        NSUInteger n = (type == 0xc || type == 0xd) ? 1 : 2;
        if (i + n > data.length || b[i] >= 128 || (n == 2 && b[i+1] >= 128)) break;
        int a = b[i], v = n == 2 ? b[i+1] : 0;
        switch (type) {
            case 14: [labels addObject:[NSString stringWithFormat:@"pitch bend strip %d = %d", (status & 15)+1, a+(v<<7)]]; break;
            case 8: case 9: [labels addObject:[NSString stringWithFormat:@"note %d %@ (%d)", a, type == 9 && v ? @"on" : @"off", v]]; break;
            case 11: [labels addObject:[NSString stringWithFormat:@"CC %d = %d", a, v]]; break;
            case 13: [labels addObject:[NSString stringWithFormat:@"channel pressure %d", a]]; break;
        }
        i += n;
    }
    return [labels componentsJoinedByString:@", "];
}

@interface Diagnostic : NSObject <NSApplicationDelegate> {
    NSWindow *window;
    NSPopUpButton *sources[2], *outputRole;
    NSTextField *status, *message;
    NSButton *listen, *send;
    MIDIClientRef client;
    MIDIPortRef inputs[2], output;
    MIDIEndpointRef destinations[2];
    NSUInteger generation;
    NSFileHandle *capture;
    NSISO8601DateFormatter *clock;
}
@end

@implementation Diagnostic
- (void)log:(NSString *)line {
    NSString *text = [NSString stringWithFormat:@"%@ %@\n", [clock stringFromDate:NSDate.date], line];
    [capture writeData:[text dataUsingEncoding:NSUTF8StringEncoding]];
    status.stringValue = line;
    status.toolTip = line;
}
- (NSButton *)button:(NSString *)title action:(SEL)action frame:(NSRect)frame {
    NSButton *button = [NSButton buttonWithTitle:title target:self action:action];
    button.frame = frame;
    [window.contentView addSubview:button];
    return button;
}
- (void)applicationDidFinishLaunching:(NSNotification *)note {
    (void)note;
    clock = [NSISO8601DateFormatter new];
    clock.formatOptions |= NSISO8601DateFormatWithFractionalSeconds;
    NSString *dir = [NSHomeDirectory() stringByAppendingPathComponent:@"Library/Logs/dMix Surface Diagnostic"];
    NSError *error = nil;
    [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:&error];
    NSString *file = [dir stringByAppendingPathComponent:[NSString stringWithFormat:@"%@-%@.log", [clock stringFromDate:NSDate.date], NSUUID.UUID.UUIDString]];
    BOOL created = [[NSFileManager defaultManager] createFileAtPath:file contents:nil attributes:nil];
    capture = created ? [NSFileHandle fileHandleForWritingAtPath:file] : nil;
    NSMenu *menu = [NSMenu new];
    NSMenuItem *appItem = [NSMenuItem new];
    [menu addItem:appItem];
    appItem.submenu = [NSMenu new];
    [appItem.submenu addItemWithTitle:@"Quit dMix Surface Diagnostic" action:@selector(terminate:) keyEquivalent:@"q"];
    NSApp.mainMenu = menu;
    window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,680,224) styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable backing:NSBackingStoreBuffered defer:NO];
    window.title = @"dMix Surface Diagnostic";
    for (int i=0; i<2; i++) {
        int y = 182-i*33;
        NSTextField *label = [NSTextField labelWithString:i ? @"MCU XT" : @"Primary MCU"];
        label.frame = NSMakeRect(16,y+2,100,22);
        [window.contentView addSubview:label];
        sources[i] = [[NSPopUpButton alloc] initWithFrame:NSMakeRect(120,y,326,28) pullsDown:NO];
        [window.contentView addSubview:sources[i]];
    }
    listen = [self button:@"Start capture" action:@selector(toggle:) frame:NSMakeRect(456,182,148,28)];
    [self button:@"Refresh ports" action:@selector(refresh:) frame:NSMakeRect(456,149,148,28)];
    outputRole = [[NSPopUpButton alloc] initWithFrame:NSMakeRect(16,99,115,28) pullsDown:NO];
    [outputRole addItemsWithTitles:@[@"Primary MCU", @"MCU XT"]];
    [window.contentView addSubview:outputRole];
    message = [[NSTextField alloc] initWithFrame:NSMakeRect(140,100,295,24)];
    message.placeholderString = @"One MIDI message in hex";
    [window.contentView addSubview:message];
    send = [self button:@"Send once" action:@selector(transmit:) frame:NSMakeRect(456,97,148,28)];
    send.enabled = NO;
    status = [NSTextField labelWithString:@""];
    status.frame = NSMakeRect(16,50,648,40);
    status.lineBreakMode = NSLineBreakByTruncatingTail;
    [window.contentView addSubview:status];
    [self button:@"Show capture file" action:@selector(reveal:) frame:NSMakeRect(14,12,170,28)];
    [window center]; [window makeKeyAndOrderFront:nil]; [NSApp activateIgnoringOtherApps:YES];
    OSStatus err = MIDIClientCreate(CFSTR("dMix Surface Diagnostic"), NULL, NULL, &client);
    if (!err) err = MIDIOutputPortCreate(client, CFSTR("Explicit feedback"), &output);
    [self refresh:nil];
    if (err || !capture) {
        listen.enabled = NO;
        status.stringValue = err ? [NSString stringWithFormat:@"CoreMIDI error %d", err] : @"Could not open capture file";
    }
}
- (void)reveal:(id)sender {
    (void)sender;
    if (capture) [[NSWorkspace sharedWorkspace] activateFileViewerSelectingURLs:@[[NSURL fileURLWithPath:capturePath(capture)]]];
}
static NSString *capturePath(NSFileHandle *file) {
    char path[MAXPATHLEN] = {0};
    if (fcntl(file.fileDescriptor, F_GETPATH, path) < 0) return NSHomeDirectory();
    return [NSString stringWithUTF8String:path];
}
- (void)refresh:(id)sender {
    (void)sender;
    if (inputs[0]) { [self log:@"Stop capture before refreshing port assignments."]; return; }
    NSMutableArray *names = [NSMutableArray arrayWithObject:@"Choose port"];
    for (ItemCount i=0; i<MIDIGetNumberOfSources(); i++) {
        NSString *name = displayName(MIDIGetSource(i));
        if ([name localizedCaseInsensitiveContainsString:@"Euphonix"] || [name localizedCaseInsensitiveContainsString:@"EuMidi"]) [names addObject:name];
    }
    for (int i=0; i<2; i++) { [sources[i] removeAllItems]; [sources[i] addItemsWithTitles:names]; }
    [self log:@"Choose the first port of the registered group for primary MCU and the next for XT."];
}
static MIDIEndpointRef resolve(NSString *name, BOOL input) {
    ItemCount count = input ? MIDIGetNumberOfSources() : MIDIGetNumberOfDestinations();
    MIDIEndpointRef match = 0;
    for (ItemCount i=0; i<count; i++) {
        MIDIEndpointRef ep = input ? MIDIGetSource(i) : MIDIGetDestination(i);
        if ([displayName(ep) isEqual:name]) { if (match) return 0; match = ep; }
    }
    return match;
}
- (void)stop {
    generation++;
    for (int i=0; i<2; i++) {
        if (inputs[i]) MIDIPortDispose(inputs[i]);
        inputs[i] = destinations[i] = 0;
        sources[i].enabled = YES;
    }
    send.enabled = NO; listen.title = @"Start capture";
}
- (void)toggle:(id)sender {
    (void)sender;
    if (inputs[0]) { [self stop]; [self log:@"Capture stopped"]; return; }
    if (!sources[0].indexOfSelectedItem || [sources[0].titleOfSelectedItem isEqual:sources[1].titleOfSelectedItem]) {
        [self log:@"Select a primary port and a different optional XT port."]; return;
    }
    NSUInteger session = ++generation;
    for (int i=0; i<2; i++) {
        if (!sources[i].indexOfSelectedItem) continue;
        NSString *name = sources[i].titleOfSelectedItem;
        NSString *role = i ? @"XT" : @"MCU";
        MIDIEndpointRef source = resolve(name, YES);
        destinations[i] = resolve(name, NO);
        OSStatus err = (source && destinations[i]) ? noErr : kMIDIUnknownEndpoint;
        if (!err) err = MIDIInputPortCreateWithBlock(client, (__bridge CFStringRef)role, &inputs[i], ^(const MIDIPacketList *list, void *context) {
            (void)context;
            const MIDIPacket *packet = &list->packet[0];
            for (UInt32 j=0; j<list->numPackets; j++, packet=MIDIPacketNext(packet)) {
                NSData *data = [NSData dataWithBytes:packet->data length:packet->length];
                MIDITimeStamp stamp = packet->timeStamp;
                dispatch_async(dispatch_get_main_queue(), ^{
                    if (self->generation == session) [self log:[NSString stringWithFormat:@"RX %@ %@ ticks=%llu | %@ | %@", role, name, stamp, hex(data), decode(data)]];
                });
            }
        });
        if (!err) err = MIDIPortConnectSource(inputs[i], source, NULL);
        if (err) { [self stop]; [self log:[NSString stringWithFormat:@"Could not open %@ (CoreMIDI %d). Refresh and reselect.", name, err]]; return; }
        [self log:[NSString stringWithFormat:@"Opened %@ on %@", role, name]];
    }
    for (int i=0; i<2; i++) sources[i].enabled = NO;
    listen.title = @"Stop capture"; send.enabled = YES;
    [self log:@"Listening. Feedback is manual."];
}
static NSData *parseMessage(NSString *text) {
    NSMutableData *data = [NSMutableData data];
    for (NSString *token in [text componentsSeparatedByCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet]) {
        if (!token.length) continue;
        if (token.length != 2 || [token rangeOfCharacterFromSet:[[NSCharacterSet characterSetWithCharactersInString:@"0123456789abcdefABCDEF"] invertedSet]].location != NSNotFound) return nil;
        UInt8 b = (UInt8)strtoul(token.UTF8String, NULL, 16);
        [data appendBytes:&b length:1];
    }
    if (data.length < 2 || data.length > 256) return nil;
    const UInt8 *b = data.bytes;
    BOOL sysex = b[0] == 0xf0;
    if (sysex && b[data.length-1] != 0xf7) return nil;
    if (!sysex && (b[0]<0x80 || b[0]>=0xf0 || data.length != ((b[0]>>4)==12 || (b[0]>>4)==13 ? 2u : 3u))) return nil;
    for (NSUInteger i=1; i<data.length-(sysex ? 1 : 0); i++) if (b[i]>127) return nil;
    return data;
}
- (void)transmit:(id)sender {
    (void)sender;
    NSInteger role = outputRole.indexOfSelectedItem;
    NSData *data = parseMessage(message.stringValue);
    if (!data || !destinations[role]) { [self log:@"Choose an open output and enter one complete channel message or SysEx (up to 256 bytes)."]; return; }
    MIDIPacketList list;
    MIDIPacket *packet = MIDIPacketListInit(&list);
    if (!MIDIPacketListAdd(&list,sizeof(list),packet,0,data.length,data.bytes)) { [self log:@"Packet too large"]; return; }
    OSStatus err = MIDISend(output,destinations[role],&list);
    [self log:[NSString stringWithFormat:@"TX %@ %@ | %@ | CoreMIDI %d", outputRole.titleOfSelectedItem, sources[role].titleOfSelectedItem, hex(data), err]];
}
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)app { (void)app; return YES; }
- (void)applicationWillTerminate:(NSNotification *)note { (void)note; [self stop]; if (client) MIDIClientDispose(client); [capture closeFile]; }
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc == 2 && !strcmp(argv[1],"--list")) {
            for (int d=0; d<2; d++) {
                ItemCount n = d ? MIDIGetNumberOfDestinations() : MIDIGetNumberOfSources();
                for (ItemCount i=0; i<n; i++) puts([[NSString stringWithFormat:@"%@  %@", d ? @"OUT" : @"IN ", displayName(d ? MIDIGetDestination(i) : MIDIGetSource(i))] UTF8String]);
            }
            return 0;
        }
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
        Diagnostic *delegate = [Diagnostic new]; NSApp.delegate = delegate;
        [NSApp run];
        (void)delegate;
    }
    return 0;
}
