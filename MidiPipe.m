#import <Foundation/Foundation.h>
#import <CoreMIDI/CoreMIDI.h>
#import <time.h>
#include "mcu-pipe.h"

// One named pair keeps the strip-1 interface. Two named pairs use numbered strips.
static MIDIEndpointRef endpoint(NSString *name, BOOL input) {
    MIDIEndpointRef found = 0;
    ItemCount n = input ? MIDIGetNumberOfSources() : MIDIGetNumberOfDestinations();
    for (ItemCount i = 0; i < n; ++i) {
        MIDIEndpointRef e = input ? MIDIGetSource(i) : MIDIGetDestination(i);
        CFStringRef value = NULL;
        MIDIObjectGetStringProperty(e, kMIDIPropertyDisplayName, &value);
        if ([CFBridgingRelease(value) isEqual:name]) {
            if (found) return 0;
            found = e;
        }
    }
    return found;
}

static MIDIEndpointRef sources[2], destinations[2];
static const char *portNames[2];
static MIDIPortRef output;

static bool portsValid(void) {
    for (int i=0;i<2;i++) {
        NSString *name=[NSString stringWithUTF8String:portNames[i]];
        if (endpoint(name,YES)!=sources[i] || endpoint(name,NO)!=destinations[i]) return false;
    }
    return true;
}

static bool sendBytes(int port, const uint8_t *bytes, size_t size) {
    MIDIPacketList packets;
    if (!MIDIPacketListAdd(&packets,sizeof(packets),MIDIPacketListInit(&packets),0,size,bytes)) return false;
    return MIDISend(output,destinations[port],&packets)==0;
}

int main(int argc, const char **argv) {
    @autoreleasepool {
        if (argc != 2 && argc != 3) return 2;
        BOOL bank = argc == 3;
        BOOL traceCycles = [NSProcessInfo.processInfo.environment[@"DMIX_TRACE_SEND_LABELS"] isEqual:@"1"];

        for (int i=0; i<argc-1; i++) {
            NSString *name = [NSString stringWithUTF8String:argv[i+1]];
            if (![name hasPrefix:@"Euphonix MIDI Euphonix Port "]) return 2;
            portNames[i]=argv[i+1];
            sources[i] = endpoint(name, YES);
            destinations[i] = endpoint(name, NO);
            if (!sources[i] || !destinations[i] || (i && sources[i]==sources[0])) return 3;
        }
        MIDIClientRef client;
        MIDIPortRef input;
        setvbuf(stdout, NULL, _IOLBF, 0);
        if (MIDIClientCreate(CFSTR("dMix one-fader test"), NULL, NULL, &client)) return 4;
        if (MIDIOutputPortCreate(client, CFSTR("Strip 1 feedback"), &output)) return 4;
        OSStatus err = MIDIInputPortCreateWithBlock(client, CFSTR("Strip 1 gestures"), &input, ^(const MIDIPacketList *list, void *ref) {
            int offset = (int)(intptr_t)ref;
            const MIDIPacket *p = list->packet;
            for (UInt32 i=0; i<list->numPackets; ++i, p=MIDIPacketNext(p)) {
                for (NSUInteger j=0; j<p->length;) {
                    UInt8 s = p->data[j++];
                    if (s >= 0xf8) continue;
                    if (s == 0xf0) {
                        while (j<p->length && p->data[j++] != 0xf7) {}
                        continue;
                    }
                    if (s < 0x80 || s >= 0xf0) break;
                    NSUInteger length = (s>>4 == 12 || s>>4 == 13) ? 1 : 2;
                    if (j+length>p->length) break;
                    int a = p->data[j], b = length==2 ? p->data[j+1] : 0;
                    if (a >= 128 || b >= 128) break;
                    mcuInput(bank,offset,s,a,b,clock_gettime_nsec_np(CLOCK_UPTIME_RAW));
                    j+=length;
                }
            }
        });
        if (err) return 4;
        for (int i=0; i<argc-1; i++)
            if (MIDIPortConnectSource(input,sources[i],(void *)(intptr_t)(i*8))) return 4;
        puts("ready");
        int result=mcuFeedback(bank,traceCycles,portsValid,sendBytes);
        MIDIClientDispose(client);
        return result;
    }
}
