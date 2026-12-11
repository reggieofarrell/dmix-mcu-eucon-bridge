// The two native MIDI transports use the same MCU event and feedback protocol.
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

static void mcuInput(bool bank, int offset, int s, int a, int b, uint64_t now) {
    if (bank) {
        if (offset==0 && s==0x90 && b && a>=0x36 && a<=0x39) {
            const char *layers[] = {"main","aux1","prev","next"};
            printf("layer %s\n", layers[a-0x36]);
        }
        if (offset==0 && (s==0x90 || s==0x80) && a>=0x2e && a<=0x31)
            printf("%s-%s %d\n", a<0x30 ? "bank" : "nudge",
                   s==0x90 && b ? "down" : "up", (a&1) ? 1 : -1);
        if ((s==0x90 || s==0x80) && a>=0x08 && a<=0x17) {
            bool pressed = s==0x90 && b;
            int strip = offset+1+(a&7);
            // Debounce each physical button independently across both MIDI ports.
            static uint64_t lastRelease[16][2];
            const uint64_t repeatWindowNs = 25 * 1000 * 1000;
            uint64_t *released = &lastRelease[strip-1][a<0x10 ? 0 : 1];

            bool repeat = pressed && *released && now-*released < repeatWindowNs;
            if (!pressed) *released = now;
            if (!repeat)
                printf("%s-%s %d\n", a<0x10 ? "solo" : "mute", pressed ? "down" : "up", strip);
        }
        if (s==0x90 && b && a>=0x18 && a<=0x1f)
            printf("select %d\n", offset+1+(a&7));
        if (s==0x90 && b && a>=0x20 && a<=0x27)
            printf("encoder-press %d\n", offset+1+(a&7));
        if (s==0xb0 && a>=0x10 && a<=0x17 && (b&0x3f))
            printf("pan %d %d\n", offset+1+(a&7), (b&0x40 ? -1 : 1)*(b&0x3f));
        if (s>=0xe0 && s<=0xe7) printf("position %d %d\n", offset+1+(s&7), a+(b<<7));
        if ((s==0x90 || s==0x80) && a>=0x68 && a<=0x6f)
            printf("%s %d\n", s==0x90 && b ? "down" : "up", offset+1+a-0x68);
    } else {
        if (s==0xe0) printf("position %d\n", a+(b<<7));
        if ((s==0x90 || s==0x80) && a==0x68) puts(s==0x90 && b ? "down" : "up");
    }
}

static int mcuFeedback(bool bank, bool traceCycles, bool (*portsValid)(void),
                       bool (*sendBytes)(int, const uint8_t *, size_t)) {
    char line[64];
    while (fgets(line,sizeof(line),stdin)) {
        uint8_t bytes[16] = {0};
        int strip = 1;
        char *command = line;
        if (bank) {
            if (!strcmp(line,"ports-check\n")) {
                if (!portsValid()) return 3;
                continue;
            }
            int generation, end;
            if (sscanf(line,"bank-ready %d%n",&generation,&end)==1 && line[end]=='\n') {
                printf("bank-ready %d\n",generation);
                continue;
            }
            int consumed;
            if (sscanf(line,"%d%n",&strip,&consumed)!=1 || strip<1 || strip>16 || line[consumed]!=' ') return 5;
            command = line+consumed+1;
        }
        // Periodic send labels use the same LCD message without filling the session log.
        bool cycle = bank && !strncmp(command,"cycle ",6);
        if (cycle) memcpy(command,"label ",6);
        int index = strip-1;
        size_t size;
        int value, end;
        if (sscanf(command,"position %d%n",&value,&end)==1 && command[end]=='\n' && value>=0 && value<=16383) {
            bytes[0]=0xe0+(index%8); bytes[1]=value & 127; bytes[2]=value>>7; size=3;
        } else if (bank && sscanf(command,"meter %d%n",&value,&end)==1 && command[end]=='\n' && value>=0 && value<=12) {
            bytes[0]=0xd0; bytes[1]=((index%8)<<4)|value; size=2;
        } else if (bank && sscanf(command,"ring %d%n",&value,&end)==1 && command[end]=='\n' && value>=0 && value<=11) {
            bytes[0]=0xb0; bytes[1]=0x30+(index%8); bytes[2]=value; size=3;
        } else if (bank && (!strcmp(command,"selected 0\n") || !strcmp(command,"selected 1\n"))) {
            bytes[0]=0x90; bytes[1]=0x18+(index%8); bytes[2]=command[9]=='1' ? 127 : 0; size=3;
        } else if (bank && (!strcmp(command,"mute 1\n") || !strcmp(command,"mute 0\n") ||
                            !strcmp(command,"solo 1\n") || !strcmp(command,"solo 0\n"))) {
            bytes[0]=0x90; bytes[1]=(command[0]=='s' ? 0x08 : 0x10)+(index%8); bytes[2]=command[5]=='1' ? 127 : 0; size=3;
        } else if (!strncmp(command,"label ",6) || (bank && !strncmp(command,"value ",6))) {
            size_t len=strcspn(command+6,"\n");
            if (len>7) return 5;
            uint8_t header[]={0xf0,0,0,0x66,0x14,0x12,0};
            header[4] += index/8;
            header[6] = (index%8)*7 + (command[0]=='v' ? 56 : 0);
            memcpy(bytes,header,sizeof(header));
            memset(bytes+7,' ',7);
            memcpy(bytes+7,command+6,len);
            bytes[14]=0xf7; size=15;
        } else return 5;
        if (!sendBytes(index/8,bytes,size)) return 6;
        if (bank && strncmp(command,"meter ",6) && (!cycle || traceCycles)) printf("sent %d %s",strip,command);
        else if (bytes[0] == 0xe0) printf("motor-sent %d\n", value);
    }
    return 0;
}
