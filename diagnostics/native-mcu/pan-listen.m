#import <Foundation/Foundation.h>
#import <CoreMIDI/CoreMIDI.h>
#include <stdio.h>
int main(void) {
    @autoreleasepool {
        MIDIClientRef client;
        MIDIEndpointRef endpoint;
        NSString *name = @"S3 Pan Measurement";
        if (MIDIClientCreate((__bridge CFStringRef)name, NULL, NULL, &client)) return 1;
        if (MIDIDestinationCreateWithBlock(client, (__bridge CFStringRef)name, &endpoint, ^(const MIDIPacketList *packets, void *ignored) {
            const MIDIPacket *p = packets->packet;
            static unsigned char running = 0;
            static int last = -1;
            for (unsigned k=0;k<packets->numPackets;k++,p=MIDIPacketNext(p)) {
                for (unsigned j=0;j<p->length;) {
                    unsigned char st=p->data[j];
                    if(st>=0xf8){j++;continue;}
                    if(st==0xf0){
                        unsigned n=j++;
                        while(j<p->length && p->data[j++]!=0xf7){}
                        if(j-n>8 && p->data[n+5]==0x12) {
                            printf("%.3f LCD offset %d text ",NSDate.date.timeIntervalSince1970,p->data[n+6]);
                            for(unsigned i=n+7;i<j && p->data[i]<128;i++)putchar(p->data[i]>=32?p->data[i]:'.');
                            putchar(10);
                        }
                        running=0; continue;
                    }
                    if(st&0x80){running=st;j++;}
                    if(running<0x80 || running>=0xf0) break;
                    int count=((running>>4)==12 || (running>>4)==13)?1:2;
                    if(j+count>p->length)break;
                    if(running==0xb0 && p->data[j]==0x36) {
                        int value=p->data[j+1]; if(value!=last){printf("%.3f CC36 %02X\n",NSDate.date.timeIntervalSince1970,value);last=value;}
                    }
                    j+=count;
                }
            }
            fflush(stdout);
        })) return 2;
        puts("Listening"); fflush(stdout); CFRunLoopRun();
    }
    return 0;
}
